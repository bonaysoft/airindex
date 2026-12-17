import { timingSafeEqual } from 'node:crypto'
import { type Context, Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import { base64url, createRemoteJWKSet, jwtVerify } from 'jose'
export type Env = {
  Bindings: {
    DB: D1Database
    MASTER_KEY: string
    ADMIN_KEY?: string
    ADMIN_SUB?: string
    OIDC_ISSUER?: string
    OIDC_CLIENT_ID?: string
  }
  Variables: { name: string; requestId: string }
}
export type C = Context<Env>
const bytes = new TextEncoder()
export const random = () => base64url.encode(crypto.getRandomValues(new Uint8Array(32)))
export const digest = async (s: string) =>
  base64url.encode(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.encode(s))))
async function key(c: C) {
  if (!c.env.MASTER_KEY || c.env.MASTER_KEY.length < 32) throw new HTTPException(503)
  return crypto.subtle.importKey(
    'raw',
    await crypto.subtle.digest('SHA-256', bytes.encode(c.env.MASTER_KEY)),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  )
}
export async function seal(c: C, scope: string, data: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const body = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: bytes.encode(scope) },
    await key(c),
    bytes.encode(JSON.stringify(data)),
  )
  return `${base64url.encode(iv)}.${base64url.encode(new Uint8Array(body))}`
}
export async function open<T>(c: C, scope: string, value: string): Promise<T> {
  const [iv, body, extra] = value.split('.')
  if (!iv || !body || extra !== undefined) throw new HTTPException(401)
  try {
    const data = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64url.decode(iv) as Uint8Array<ArrayBuffer>, additionalData: bytes.encode(scope) },
      await key(c),
      base64url.decode(body) as Uint8Array<ArrayBuffer>,
    )
    return JSON.parse(new TextDecoder().decode(data))
  } catch {
    throw new HTTPException(401)
  }
}
export async function client(c: C) {
  const token = c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1] || c.req.query('apikey')
  if (
    !token ||
    !(await c.env.DB.prepare('SELECT id FROM client_keys WHERE digest=?')
      .bind(await digest(token))
      .first())
  )
    throw new HTTPException(401)
}
const cookie = { httpOnly: true, secure: true, path: '/', sameSite: 'Lax' as const }
const session = '__Host-index'
const pending = '__Host-pkce'
function mode({ MASTER_KEY, ADMIN_KEY, ADMIN_SUB, OIDC_ISSUER, OIDC_CLIENT_ID }: Env['Bindings']) {
  if (!MASTER_KEY || MASTER_KEY.length < 32) return 'locked'
  if ([ADMIN_SUB, OIDC_ISSUER, OIDC_CLIENT_ID].some((value) => value !== undefined))
    return ADMIN_SUB && OIDC_ISSUER && OIDC_CLIENT_ID ? 'oidc' : 'locked'
  return ADMIN_KEY && ADMIN_KEY.length >= 32 && ADMIN_KEY !== MASTER_KEY ? 'key' : 'locked'
}

async function discovery(c: C) {
  const issuer = c.env.OIDC_ISSUER
  const response = await fetch(`${issuer}/.well-known/openid-configuration`, { redirect: 'manual' })
  if (!response.ok) throw new HTTPException(502)
  const meta = await response.json<{
    issuer: string
    authorization_endpoint: string
    token_endpoint: string
    jwks_uri: string
  }>()
  if (meta.issuer !== issuer) throw new HTTPException(502)
  return meta
}
export const auth = new Hono<Env>()
auth.get('/mode', (c) => c.json({ mode: mode(c.env) }))
auth.post('/login', async (c) => {
  const key = c.env.ADMIN_KEY
  if (mode(c.env) !== 'key' || !key) throw new HTTPException(403)
  const input = await c.req.json<{ key?: unknown }>()
  if (
    typeof input?.key !== 'string' ||
    !timingSafeEqual(bytes.encode(await digest(input.key)), bytes.encode(await digest(key)))
  )
    throw new HTTPException(401)
  const maxAge = 12 * 3600
  const exp = Math.floor(Date.now() / 1000) + maxAge
  setCookie(c, session, await seal(c, 'owner-key', { sub: await digest(key), exp }), { ...cookie, maxAge })
  return c.json({ ok: true })
})
auth.get('/login', async (c) => {
  if (mode(c.env) !== 'oidc' || !c.env.OIDC_CLIENT_ID) return c.redirect('/')
  const meta = await discovery(c)
  const url = new URL(meta.authorization_endpoint)
  const proof = { nonce: random(), state: random(), verifier: random(), exp: Date.now() + 300000 }
  setCookie(c, pending, await seal(c, 'login', proof), { ...cookie, maxAge: 300 })
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: c.env.OIDC_CLIENT_ID,
    redirect_uri: new URL('/auth/callback', c.req.url).href,
    scope: 'openid profile',
    nonce: proof.nonce,
    state: proof.state,
    code_challenge_method: 'S256',
    code_challenge: await digest(proof.verifier),
  }).toString()
  if (c.req.query('prompt') === 'select_account') url.searchParams.set('prompt', 'select_account')
  return c.redirect(url.href)
})
auth.get('/callback', async (c) => {
  if (mode(c.env) !== 'oidc' || !c.env.OIDC_CLIENT_ID) throw new HTTPException(403)
  const proof = await open<{ nonce: string; state: string; verifier: string; exp: number }>(
    c,
    'login',
    getCookie(c, pending) ?? '',
  )
  deleteCookie(c, pending, cookie)
  const code = c.req.query('code')
  if (proof.exp < Date.now() || proof.state !== c.req.query('state') || !code) throw new HTTPException(401)
  const meta = await discovery(c)
  const r = await fetch(meta.token_endpoint, {
    method: 'POST',
    redirect: 'manual',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: c.env.OIDC_CLIENT_ID,
      redirect_uri: new URL('/auth/callback', c.req.url).href,
      code_verifier: proof.verifier,
    }),
  })
  if (!r.ok) throw new HTTPException(401)
  const { id_token } = await r.json<{ id_token: string }>()
  const { payload } = await jwtVerify(id_token, createRemoteJWKSet(new URL(meta.jwks_uri)), {
    issuer: meta.issuer,
    audience: c.env.OIDC_CLIENT_ID,
    requiredClaims: ['sub', 'exp'],
  })
  if (payload.nonce !== proof.nonce) throw new HTTPException(401)
  if (payload.sub !== c.env.ADMIN_SUB) return c.redirect('/?denied')
  setCookie(
    c,
    session,
    await seal(c, 'owner', { sub: payload.sub, name: String(payload.name || 'Admin'), exp: payload.exp }),
    { ...cookie, maxAge: Math.max(0, Number(payload.exp) - Math.floor(Date.now() / 1000)) },
  )
  return c.redirect('/')
})
auth.post('/logout', (c) => {
  deleteCookie(c, session, cookie)
  return c.json({ ok: true })
})
export async function admin(c: C) {
  const method = mode(c.env)
  if (method === 'locked') throw new HTTPException(401)
  if (method === 'key' && c.env.ADMIN_KEY) {
    const user = await open<{ sub: string; exp: number }>(c, 'owner-key', getCookie(c, session) ?? '')
    if (user.sub !== (await digest(c.env.ADMIN_KEY)) || !(user.exp * 1000 > Date.now())) throw new HTTPException(401)
    c.set('name', 'Admin')
    return
  }
  const user = await open<{ sub: string; name: string; exp: number }>(c, 'owner', getCookie(c, session) ?? '')
  if (!user.sub || user.sub !== c.env.ADMIN_SUB || user.exp * 1000 <= Date.now()) throw new HTTPException(401)
  c.set('name', user.name)
}
