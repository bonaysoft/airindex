import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import type { C } from './auth'
import { accepts, directOnly, type Release, searchSite, site } from './cardigann'
import { TrackerLoginError } from './cardigann/transport'
import { music } from './definitions'
import { connection, type rows } from './indexers'
import { currentRevision, TunnelError, withExit } from './network'
import { MusicResourceUnavailableError, type SearchTrack } from './providers'
import { categories, enabled, videoFilter } from './torznab'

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
    return (
      await searchSite(platform, q, cat, false, (await connection(c, row))?.account, {
        '.Query.Type': c.req.query('t') ?? 'search',
        '.Query.Season': c.req.query('season') ?? '',
        '.Query.Ep': c.req.query('ep') ?? '',
        '.Query.Artist': c.req.query('artist') ?? '',
        '.Query.Album': c.req.query('album') ?? '',
        '.Query.Title': c.req.query('track') ?? q,
      })
    ).map((track) => ({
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
  const { instances, exact, platform } = await enabled(c)
  const video = videoFilter(c, q)
  const prefix = /^(netease|qqmusic|kuwo):(?:track:)?[\w-]+$/.exec(q)?.[1]
  if (prefix && platform && prefix !== platform) throw new HTTPException(400)
  const selected = platform ?? prefix ?? (!video.group && !exact && /^\d+$/.test(q) ? 'netease' : undefined)
  const requested =
    z
      .string()
      .regex(/^\d{4}(,\d{4}){0,30}$/)
      .optional()
      .parse(c.req.query('cat'))
      ?.split(',')
      .map(Number) ?? []
  const cat = video.group
    ? requested.length
      ? requested.filter((id) => Math.floor(id / 1000) * 1000 === video.group)
      : [video.group]
    : requested
  const active = instances.filter((r) => {
    if (video.group && !cat.length) return false
    if (!r.platform.startsWith('bt:'))
      return !video.group && accepts(cat, 3000) && (!selected || r.platform === selected)
    return (
      c.req.query('t') !== 'music' &&
      !prefix &&
      (!cat.length || site(r.platform).upstream || categories(r.platform).some((m) => accepts(cat, m.code)))
    )
  })
  const expired: string[] = []
  if (!active.length) return { hits: [], failed: [], tunnelFailures: [], expired }
  const pages = await Promise.allSettled(
    active.map((row) => withExit(c, row.exit_name, () => catalogue(c, row, q, cat), row.revision)),
  )
  const failed: string[] = []
  const tunnelFailures: string[] = []
  const lists = pages.map((page, i) => {
    if (page.status === 'fulfilled') return page.value.filter((hit) => video.matches(hit.track.title))
    if (!active[i].platform.startsWith('bt:'))
      console.warn(
        JSON.stringify({
          event: 'music_search_failed',
          source: active[i].id,
          error: String(page.reason),
          ...(page.reason instanceof MusicResourceUnavailableError ? page.reason.availability : {}),
        }),
      )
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
