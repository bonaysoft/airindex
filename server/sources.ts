import { HTTPException } from 'hono/http-exception'
import { type C, random, seal } from './auth'
import { searchSite, site } from './cardigann'
import { session as verifyTracker } from './cardigann/session'
import { music } from './definitions'
import { browserSync, type Connection, connection, instance, probeInput, trackerConnection } from './indexers'
import { currentRevision } from './network'

export async function session(c: C, id: string) {
  const row = await instance(c, id, 410)
  const value = await connection(c, row)
  const { platform } = music(row.platform)
  return {
    generation: row.generation,
    directMediaHost: platform.directMediaHost,
    provider: platform.open(value?.account ?? null),
  }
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
  if (browserSync(platform)) throw new HTTPException(409)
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
  if (!music(platform).importable) throw new HTTPException(409)
  const p = music(platform).platform
  if (!account) throw new HTTPException(400)
  const profile = await p.open(account).account()
  if (!profile) throw new HTTPException(409)
  await save(c, id, { account, profile })
  return { displayName: profile.displayName }
}
