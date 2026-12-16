import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import type { C } from './auth'
import { currentRevision, withSource } from './network'
import { type SearchTrack, search, searchKuwo, searchQQ } from './providers'
import { read } from './sources'

export const sourceId = z.enum(['netease', 'qqmusic', 'kuwo'])
type Source = z.infer<typeof sourceId>
type Match = { source: Source; generation: string; revision: string; track: SearchTrack }
const catalogues = { netease: search, qqmusic: searchQQ, kuwo: searchKuwo }

async function catalogue(c: C, source: Source, q: string): Promise<Match[]> {
  const { account, generation } = await read(c, source)
  const tracks = await catalogues[source](account, q)
  const unique = new Map(tracks.map((t) => [t.id, t]))
  return [...unique.values()].slice(0, 30).map((track) => ({ source, generation, revision: currentRevision(), track }))
}

export async function matches(c: C) {
  const q = ['artist', 'album', 'q', 'track']
    .map((k) => c.req.query(k))
    .filter(Boolean)
    .join(' ')
    .trim()
  if (!q || q.length > 160) throw new HTTPException(400)
  const filter = sourceId.optional().parse(c.req.query('source'))
  const prefix = /^(netease|qqmusic|kuwo):(?:track:)?[\w-]+$/.exec(q)?.[1]
  if (prefix && filter && prefix !== filter) throw new HTTPException(400)
  const selected = filter ?? sourceId.optional().parse(prefix) ?? (/^\d+$/.test(q) ? 'netease' : undefined)
  const ids = selected ? [selected] : sourceId.options
  const pages = await Promise.allSettled(ids.map((id) => withSource(c, id, () => catalogue(c, id, q))))
  const failed: Source[] = []
  const lists = pages.map((page, i) => {
    if (page.status === 'fulfilled') return page.value
    failed.push(ids[i])
    return []
  })
  if (failed.length === ids.length) throw new HTTPException(502)
  const hits: Match[] = []
  for (let i = 0; i < Math.max(...lists.map((list) => list.length)); i++) {
    for (const list of lists) if (list[i]) hits.push(list[i])
  }
  return { hits, failed }
}
