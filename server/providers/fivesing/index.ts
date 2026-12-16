import { z } from 'zod'
import {
  anonymousMusicPlatform,
  musicWebAudio,
  musicWebAudioUrl,
  musicWebBytes,
  parseMusicWebJson,
  webMusicUnavailable,
} from '../music-web-platform'
import type { SearchTrack } from '../ports'

const NAME = '5sing'
const ORIGIN = 'https://5sing.kugou.com'
export const FIVESING_SEARCH = 'http://search.5sing.kugou.com'
const LIMIT = 20
const trackKey = /^(yc|fc|bz)-([1-9]\d{0,19})$/
const hit = z.object({
  songId: z.coerce.number().int().positive(),
  songName: z.string(),
  singer: z.string().nullish(),
  typeEname: z.enum(['yc', 'fc', 'bz']),
})
const results = z.object({ list: z.array(z.unknown()) })
const file = z.object({ url: z.string(), size: z.coerce.number().int().positive(), ext: z.string() })
const link = z.object({
  code: z.number().int(),
  data: z
    .object({
      squrl: z.string().nullish(),
      sqsize: z.unknown().optional(),
      sqext: z.string().nullish(),
      hqurl: z.string().nullish(),
      hqsize: z.unknown().optional(),
      hqext: z.string().nullish(),
      lqurl: z.string().nullish(),
      lqsize: z.unknown().optional(),
      lqext: z.string().nullish(),
    })
    .optional(),
})

function text(value: string) {
  return value
    .replace(/<[^>]*>/g, '')
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#039;', "'")
    .trim()
}

export async function searchFivesing(_account: unknown, q: string): Promise<SearchTrack[]> {
  const term = q.trim()
  if (!term) return []
  if (term.length > 300) throw new Error('Music search query is too long.')
  const url = new URL('/home/json', FIVESING_SEARCH)
  url.search = new URLSearchParams({ keyword: term, sort: '1', page: '1', filter: '0', type: '0' }).toString()
  const page = results.safeParse(
    parseMusicWebJson(await musicWebBytes(url, NAME, { Referer: `${ORIGIN}/` }, 1024 * 1024), NAME),
  )
  if (!page.success) throw webMusicUnavailable('malformed_response', '5sing returned an unexpected search result.')
  const tracks: SearchTrack[] = []
  for (const entry of page.data.list) {
    const row = hit.safeParse(entry)
    if (!row.success) continue
    const title = text(row.data.songName)
    if (!title) continue
    tracks.push({
      id: `${row.data.typeEname}-${row.data.songId}`,
      title,
      artists: [text(row.data.singer ?? '')].filter(Boolean),
    })
    if (tracks.length === LIMIT) break
  }
  return tracks
}

async function resolveFivesing(trackId: string) {
  const [, type, id] = trackKey.exec(trackId) ?? []
  if (!id) throw webMusicUnavailable('provider_unavailable', 'The 5sing track ID is invalid.')
  const url = new URL('https://5sapi.kugou.com/song/getSongUrl')
  url.search = new URLSearchParams({ songid: id, songtype: type }).toString()
  const answer = link.safeParse(parseMusicWebJson(await musicWebBytes(url, NAME, { Referer: `${ORIGIN}/` }), NAME))
  if (!answer.success) throw webMusicUnavailable('malformed_response', '5sing returned an unexpected audio answer.')
  const data = answer.data.data
  const choice = data
    ? (['sq', 'hq', 'lq'] as const)
        .map((q) => file.safeParse({ url: data[`${q}url`], size: data[`${q}size`], ext: data[`${q}ext`] }).data)
        .find((f) => f?.ext === 'mp3' && f.url)
    : undefined
  const audio = choice && musicWebAudioUrl(choice.url, ['kugou.com'])
  if (answer.data.code !== 1000 || !choice || !audio) {
    throw webMusicUnavailable('provider_unavailable', '5sing did not provide a complete song file.')
  }
  return musicWebAudio(audio, NAME, ORIGIN, (length) => length === choice.size)
}

export const fivesingMusicPlatform = anonymousMusicPlatform('5sing', NAME, resolveFivesing)
