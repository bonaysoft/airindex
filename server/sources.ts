import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { type C, open, random, seal } from './auth'
import { currentRevision } from './network'
import { type ConnectedMusicAccount, type ConnectorAuthTransition, createMusicPlatformRegistry } from './providers'

const platforms = createMusicPlatformRegistry()
export const names: Record<string, string> = { netease: '网易云音乐', qqmusic: 'QQ 音乐', kuwo: '酷我音乐' }
export function platform(id: string) {
  const p = platforms.get(id)
  if (!p) throw new HTTPException(404)
  return p
}
type Connection = { account: unknown; profile: ConnectedMusicAccount }
export async function read(c: C, id: string) {
  const row = await c.env.DB.prepare('SELECT ciphertext,generation FROM sources WHERE id=?')
    .bind(id)
    .first<{ ciphertext: string; generation: string }>()
  if (!row) return { account: null, profile: null, generation: 'public' }
  return { ...(await open<Connection>(c, `source:${id}`, row.ciphertext)), generation: row.generation }
}
export async function session(c: C, id: string) {
  const p = platform(id)
  const conn = await read(c, id)
  return { ...conn, provider: p.open(conn.account) }
}
export async function sources(c: C) {
  return Promise.all(
    [...platforms.values()].map(async (p) => {
      const { profile } = await read(c, p.id)
      return {
        id: p.id,
        name: names[p.id],
        connected: !!profile,
        account: profile?.displayName,
        search: true,
        qr: p.accountAuth?.modes.includes('qr'),
        authModes: p.accountAuth?.modes,
      }
    }),
  )
}
async function save(c: C, id: string, value: Connection) {
  const cipher = await seal(c, `source:${id}`, value)
  const sql =
    'INSERT INTO sources (id,ciphertext,generation,created_at,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO ' +
    'UPDATE SET ciphertext=excluded.ciphertext,generation=excluded.generation,updated_at=excluded.updated_at'
  await c.env.DB.prepare(sql).bind(id, cipher, random(), Date.now(), Date.now()).run()
}
export async function connect(c: C, id: string, account: unknown) {
  const p = platform(id)
  if (!account) throw new HTTPException(400)
  const profile = await p.open(account).account()
  if (!profile) throw new HTTPException(409)
  await save(c, id, { account, profile })
  return (await read(c, id)).profile
}
export async function transition(c: C, id: string, result: ConnectorAuthTransition) {
  if (result.status === 'connected') {
    await save(c, id, { account: result.credentials, profile: result.account })
    return { status: result.status, account: result.account }
  }
  if (result.status !== 'pending') return { status: result.status }
  const { challenge } = result
  const state = await seal(c, `login:${id}:${currentRevision()}`, {
    state: result.state,
    exp: Date.parse(challenge.expiresAt),
  })
  return { status: result.status, state, challenge, url: challenge.type === 'qr' ? challenge.url : undefined }
}
export async function login(
  c: C,
  id: string,
  body: { state?: string; method?: string; action?: string; input?: Record<string, string> },
) {
  const handler = platform(id).accountAuth
  if (!handler) throw new HTTPException(404)
  if (!body.state)
    return transition(c, id, await handler.start({ method: body.method ?? 'qr', input: body.input ?? {} }))
  const saved = await open<{ state: unknown; exp: number }>(c, `login:${id}:${currentRevision()}`, body.state)
  if (!(saved.exp > Date.now())) return { status: 'expired' }
  return transition(
    c,
    id,
    await handler.continue(saved.state, { action: body.action ?? 'poll', input: body.input ?? {} }),
  )
}
export const loginBody = z.object({
  state: z.string().optional(),
  method: z.string().optional(),
  action: z.string().optional(),
  input: z.record(z.string(), z.string()).optional(),
})
