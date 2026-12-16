import { z } from 'zod'
import { musicWebJson, webMusicUnavailable } from '../music-web-platform'
import type { SearchTrack } from '../ports'

import { NAME, ORIGIN, readKuwoTrack, trackKey } from './catalogue'

const LIMIT = 12
const results = z.object({ abslist: z.array(z.unknown()) })
const hit = z.object({
  MUSICRID: z
    .string()
    .transform((value) => value.replace(/^MUSIC_/, ''))
    .pipe(trackKey),
  SONGNAME: z.string().nullish(),
  NAME: z.string().nullish(),
  ALBUM: z.string().nullish(),
  ARTIST: z.string().nullish(),
  DURATION: z.coerce.number().int().positive().max(86400).optional().catch(undefined),
})

function artists(value: string | null | undefined) {
  return (value ?? '')
    .split('&')
    .map((name) => name.trim())
    .filter(Boolean)
}

export async function searchKuwo(_account: unknown, q: string): Promise<SearchTrack[]> {
  const term = q.trim()
  if (!term) return []
  if (term.length > 300) throw new Error('Music search query is too long.')
  const id = /^(?:kuwo:(?:track:)?)?([1-9]\d{0,19})$/.exec(term)?.[1]
  if (id) {
    const song = await readKuwoTrack(id)
    if (!song.name?.trim()) return []
    return [
      {
        id,
        title: song.name.trim(),
        artists: artists(song.artist),
        album: song.album?.trim() || undefined,
        durationMs: song.duration * 1000,
      },
    ]
  }
  const url = new URL('https://search.kuwo.cn/r.s')
  url.search = new URLSearchParams({
    all: term,
    pn: '0',
    rn: String(LIMIT),
    ft: 'music',
    encoding: 'utf8',
    rformat: 'json',
    mobi: '1',
  }).toString()
  const page = results.safeParse(await musicWebJson(url, NAME, ORIGIN))
  if (!page.success) throw webMusicUnavailable('malformed_response', 'Kuwo returned an unexpected search result.')
  const seen = new Set<string>()
  const tracks: SearchTrack[] = []
  for (const entry of page.data.abslist) {
    const row = hit.safeParse(entry)
    if (!row.success) continue
    const { MUSICRID: id, SONGNAME, NAME, ALBUM, ARTIST, DURATION } = row.data
    const title = SONGNAME?.trim() || NAME?.trim()
    if (!title || seen.has(id)) continue
    seen.add(id)
    tracks.push({
      id,
      title,
      artists: artists(ARTIST),
      album: ALBUM?.trim() || undefined,
      durationMs: DURATION && DURATION * 1000,
    })
    if (tracks.length === LIMIT) break
  }
  return tracks
}
