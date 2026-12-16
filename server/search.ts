import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import type { C } from './auth'
import { accepts, directOnly, type Release, searchSite } from './cardigann'
import { TrackerLoginError } from './cardigann/transport'
import { directory, music } from './definitions'
import { connection, rows } from './indexers'
import { currentRevision, TunnelError, withExit } from './network'
import type { SearchTrack } from './providers'

export const sourceId = z.enum(directory.filter((d) => d.type === 'music').map((d) => d.id))
type Match = { source: string; platform: string; generation: string; revision: string; track: SearchTrack | Release }
async function catalogue(
  c: C,
  row: Awaited<ReturnType<typeof rows>>[number],
  q: string,
  cat: number[],
): Promise<Match[]> {
  const { id: source, platform, generation } = row
  if (platform.startsWith('bt:')) {
    if (directOnly(platform) && row.exit_name !== 'direct') throw new HTTPException(403)
    return (await searchSite(platform, q, cat, false, (await connection(c, row))?.account)).map((track) => ({
      source,
      platform,
      generation,
      revision: currentRevision(),
      track,
    }))
  }
  const tracks = await music(platform).search((await connection(c, row))?.account ?? null, q)
  const unique = new Map(tracks.map((t) => [t.id, t]))
  return [...unique.values()]
    .slice(0, 30)
    .map((track) => ({ source, platform, generation, revision: currentRevision(), track }))
}

export async function matches(c: C) {
  const q = ['artist', 'album', 'q', 'track']
    .map((k) => c.req.query(k))
    .filter(Boolean)
    .join(' ')
    .trim()
  if (!q || q.length > 160) throw new HTTPException(400)
  const selector = z.union([sourceId, z.uuidv7()]).optional()
  const filter = selector.parse(c.req.query('source'))
  const requested = selector.parse(c.req.query('indexer'))
  const platform = sourceId.safeParse(filter).data
  if (requested && filter && !platform && requested !== filter) throw new HTTPException(400)
  const exact = requested ?? (platform ? undefined : filter)
  const prefix = /^(netease|qqmusic|kuwo):(?:track:)?[\w-]+$/.exec(q)?.[1]
  if (prefix && platform && prefix !== platform) throw new HTTPException(400)
  const selected = platform ?? prefix ?? (!exact && /^\d+$/.test(q) ? 'netease' : undefined)
  const cat =
    z
      .string()
      .regex(/^\d{4}(,\d{4}){0,30}$/)
      .optional()
      .parse(c.req.query('cat'))
      ?.split(',')
      .map(Number) ?? []
  const active = (await rows(c)).filter(
    (r) =>
      r.status === 'enabled' &&
      (!exact || r.id === exact) &&
      (r.platform.startsWith('bt:')
        ? c.req.query('t') !== 'music' && !platform && !prefix
        : accepts(cat, 3000) && (!selected || r.platform === selected)),
  )
  const expired: string[] = []
  if (!active.length) return { hits: [], failed: [], tunnelFailures: [], expired }
  const pages = await Promise.allSettled(
    active.map((row) => withExit(c, row.exit_name, () => catalogue(c, row, q, cat), row.revision)),
  )
  const failed: string[] = []
  const tunnelFailures: string[] = []
  const lists = pages.map((page, i) => {
    if (page.status === 'fulfilled') return page.value
    if (page.reason instanceof TunnelError) tunnelFailures.push(active[i].id)
    if (page.reason instanceof TrackerLoginError) expired.push(active[i].id)
    failed.push(active[i].id)
    return []
  })
  if (tunnelFailures.length === active.length) throw new TunnelError()
  if (expired.length && failed.length === active.length) throw new TrackerLoginError()
  if (failed.length === active.length) throw new HTTPException(502)
  const hits: Match[] = []
  for (let i = 0; i < Math.max(...lists.map((list) => list.length)); i++) {
    for (const list of lists) if (list[i]) hits.push(list[i])
  }
  return { hits, failed, tunnelFailures, expired }
}
