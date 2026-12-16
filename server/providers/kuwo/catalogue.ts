import { z } from 'zod'
import { musicWebJson, webMusicUnavailable } from '../music-web-platform'

export const ORIGIN = 'https://www.kuwo.cn'
export const API = 'https://wapi.kuwo.cn'
export const NAME = 'Kuwo'
export const trackKey = z.string().regex(/^[1-9]\d{0,19}$/)
const details = z.object({
  code: z.literal(200),
  data: z.object({
    rid: z.union([z.string(), z.number().int().positive()]).transform(String),
    name: z.string().nullish(),
    artist: z.string().nullish(),
    album: z.string().nullish(),
    duration: z.number().int().positive(),
    payInfo: z.object({ cannotDownload: z.union([z.literal(0), z.literal(1)]) }).optional(),
  }),
})

export async function readKuwoTrack(trackId: string) {
  if (!trackKey.safeParse(trackId).success)
    throw webMusicUnavailable('provider_unavailable', 'The Kuwo track ID is invalid.')
  const infoUrl = new URL('/api/www/music/musicInfo', API)
  infoUrl.searchParams.set('mid', trackId)
  const song = details.safeParse(await musicWebJson(infoUrl, NAME, ORIGIN))
  if (!song.success || song.data.data.rid !== trackId) {
    throw webMusicUnavailable('malformed_response', 'Kuwo did not confirm the requested song.')
  }
  return song.data.data
}
