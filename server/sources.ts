import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { type C, open, random, seal } from './auth'
import { searchSite, site } from './cardigann'
import { session as verifyTracker } from './cardigann/session'
import { music } from './definitions'
import { type Connection, connection, instance, probeInput, trackerConnection } from './indexers'
import { currentRevision } from './network'
import type { ConnectorAuthTransition } from './providers'

export async function session(c: C, id: string) {
  const row = await instance(c, id, 410)
  const value = await connection(c, row)
  return { generation: row.generation, provider: music(row.platform).platform.open(value?.account ?? null) }
}
async function save(c: C, id: string, value: Connection) {
  const cipher = await seal(c, `source:${id}`, value)
  const saved = await c.env.DB.prepare(
    'UPDATE indexers SET credentials_encrypted=?,generation=?,revision=?,updated_at=? WHERE id=? AND deleted_at IS NULL AND revision=? RETURNING id',
  )
    .bind(cipher, random(), random(), Date.now(), id, currentRevision())
    .first()
  if (!saved) throw new HTTPException(410)
}
export async function connect(c: C, id: string, platform: string, account: unknown) {
  if (platform.startsWith('bt:')) {
    const value = await trackerConnection(platform, account)
    const rule = site(platform)
    if (rule.login?.test) {
      await verifyTracker(rule, value.account)
    } else {
      const probe = probeInput.parse((await c.req.json()).probe) ?? 'Ubuntu'
      if (!(await searchSite(platform, probe, [], true, value.account)).length) throw new HTTPException(502)
    }
    await save(c, id, value)
    return { displayName: value.profile.displayName }
  }
  const p = music(platform).platform
  if (!account) throw new HTTPException(400)
  const profile = await p.open(account).account()
  if (!profile) throw new HTTPException(409)
  await save(c, id, { account, profile })
  return { displayName: profile.displayName }
}
export async function transition(c: C, id: string, result: ConnectorAuthTransition, draft: boolean) {
  if (result.status === 'connected') {
    const value = { account: result.credentials, profile: result.account }
    if (draft)
      return {
        status: result.status,
        login: await seal(c, `draft:${id}:${currentRevision()}`, { ...value, exp: Date.now() + 600000 }),
      }
    await save(c, id, value)
    return { status: result.status, account: { displayName: result.account.displayName } }
  }
  if (result.status !== 'pending') return { status: result.status }
  const { challenge } = result
  const state = await seal(c, `login:${draft}:${id}`, {
    state: result.state,
    revision: currentRevision(),
    exp: Date.parse(challenge.expiresAt),
  })
  return { status: result.status, state, challenge, url: challenge.type === 'qr' ? challenge.url : undefined }
}
export async function login(
  c: C,
  id: string,
  platform: string,
  body: { state?: string; method?: string; action?: string; input?: Record<string, string> },
  draft = false,
) {
  const handler = music(platform).platform.accountAuth
  if (!handler) throw new HTTPException(404)
  if (!body.state)
    return transition(c, id, await handler.start({ method: body.method ?? 'qr', input: body.input ?? {} }), draft)
  const saved = await open<{ state: unknown; exp: number; revision: string }>(c, `login:${draft}:${id}`, body.state)
  if (saved.revision !== currentRevision() || !(saved.exp > Date.now())) return { status: 'expired' }
  return transition(
    c,
    id,
    await handler.continue(saved.state, { action: body.action ?? 'poll', input: body.input ?? {} }),
    draft,
  )
}
export const loginBody = z.object({
  state: z.string().optional(),
  method: z.string().optional(),
  action: z.string().optional(),
  input: z.record(z.string(), z.string()).optional(),
})
