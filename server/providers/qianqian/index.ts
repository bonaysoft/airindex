import { createHash } from 'node:crypto'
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

const NAME = 'Qianqian'
const API = 'https://music.91q.com'
const WEB_PLAYER_APP = { id: '16073360', secret: '0b50b02fd0d73a9c4c8c3a781c30845f' }
const LIMIT = 20
const tsid = z.string().regex(/^T\d{1,20}$/)
const hit = z.object({
  TSID: tsid,
  title: z.string(),
  artist: z.array(z.object({ name: z.string() })).catch([]),
  albumTitle: z.string().nullish(),
  duration: z.number().int().positive().optional().catch(undefined),
  isVip: z.number().int(),
})
const results = z.object({ data: z.object({ typeTrack: z.array(z.unknown()).catch([]) }).optional() })
const link = z.object({
  data: z
    .object({
      TSID: tsid,
      path: z.string().optional(),
      format: z.string().optional(),
      size: z.number().int().positive().optional(),
      rate: z.number().int().positive().optional(),
    })
    .optional(),
})

async function call(path: string, params: Record<string, string>) {
  const query = { ...params, appid: WEB_PLAYER_APP.id, timestamp: String(Math.floor(Date.now() / 1000)) }
  const signed = Object.keys(query)
    .sort()
    .map((k) => `${k}=${query[k as keyof typeof query]}`)
    .join('&')
  const url = new URL(path, API)
  url.search = new URLSearchParams({
    ...query,
    sign: createHash('md5')
      .update(signed + WEB_PLAYER_APP.secret)
      .digest('hex'),
  }).toString()
  return parseMusicWebJson(await musicWebBytes(url, NAME, { Referer: `${API}/` }, 1024 * 1024), NAME)
}

export async function searchQianqian(_account: unknown, q: string): Promise<SearchTrack[]> {
  const term = q.trim()
  if (!term) return []
  if (term.length > 300) throw new Error('Music search query is too long.')
  const page = results.safeParse(
    await call('/v1/search', { word: term, type: '1', pageNo: '1', pageSize: String(LIMIT) }),
  )
  if (!page.success || !page.data.data)
    throw webMusicUnavailable('malformed_response', 'Qianqian returned an unexpected search result.')
  const tracks: SearchTrack[] = []
  for (const entry of page.data.data.typeTrack) {
    const row = hit.safeParse(entry)
    if (!row.success || row.data.isVip !== 0 || !row.data.title.trim()) continue
    const { TSID, title, artist, albumTitle, duration } = row.data
    tracks.push({
      id: TSID,
      title: title.trim(),
      artists: artist.map((a) => a.name.trim()).filter(Boolean),
      album: albumTitle?.trim() || undefined,
      durationMs: duration && duration * 1000,
    })
  }
  return tracks
}

async function resolveQianqian(trackId: string, durationMs?: number | null) {
  if (!tsid.safeParse(trackId).success)
    throw webMusicUnavailable('provider_unavailable', 'The Qianqian track ID is invalid.')
  const answer = link.safeParse(await call('/v1/song/tracklink', { TSID: trackId, rate: '320' }))
  if (!answer.success) throw webMusicUnavailable('malformed_response', 'Qianqian returned an unexpected audio answer.')
  const data = answer.data.data
  const file = data?.path && musicWebAudioUrl(data.path, ['dmhmusic.com'])
  if (!data || data.TSID !== trackId || data.format !== 'mp3' || !data.size || !data.rate || !durationMs || !file) {
    throw webMusicUnavailable('trial_only', 'Qianqian did not provide the complete song.')
  }
  const { size, rate } = data
  return musicWebAudio(
    file,
    NAME,
    API,
    (length) => length === size && Math.abs((length * 8) / (rate * 1000) - durationMs / 1000) <= 3,
  )
}

export const qianqianMusicPlatform = anonymousMusicPlatform('qianqian', NAME, resolveQianqian)
