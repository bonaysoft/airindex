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

const NAME = 'Migu'
const API = 'https://c.musicapp.migu.cn'
const ORIGIN = 'https://h5.nf.migu.cn'
const HEADERS = {
  Origin: ORIGIN,
  Referer: `${ORIGIN}/`,
  ua: 'Android_migu',
  version: '6.8.8',
  channel: '014021I',
  subchannel: '014021I',
  birth: 'h5page',
  signature: '1',
}
const H5_PLAYER_KEY = new TextEncoder().encode('Jk8qzuePiJ1qE3mDYhLQ3T73DtDoAhLP')
const LIMIT = 20
const PQ_BITS_PER_SECOND = 128_000
const digits = z.string().regex(/^[1-9]\d{0,19}$/)
const trackKey = /^([1-9]\d{0,19})-([1-9]\d{0,19})$/
const named = z.object({ name: z.string() })
const hit = z.object({
  contentId: digits,
  copyrightId: digits,
  name: z.string(),
  singers: z.array(named).catch([]),
  albums: z.array(named).catch([]),
  rateFormats: z.array(z.object({ formatType: z.string(), resourceType: z.string() })).catch([]),
})
const results = z.object({ songResultData: z.object({ result: z.array(z.unknown()).catch([]) }).optional() })
const listen = z.object({
  code: z.string(),
  data: z
    .object({
      url: z.string(),
      audioFormatType: z.string(),
      song: z.object({ contentId: digits, duration: z.number().int().positive() }),
    })
    .optional(),
})

export function decodeMiguAnswer(bytes: Uint8Array) {
  if (bytes[0] === 0x7b || bytes.length < 5) return bytes
  const seed = bytes[3]
  return bytes.subarray(4).map((b, i) => (b + seed - H5_PLAYER_KEY[i % H5_PLAYER_KEY.length]) & 0xff)
}

export async function searchMigu(_account: unknown, q: string): Promise<SearchTrack[]> {
  const term = q.trim()
  if (!term) return []
  if (term.length > 300) throw new Error('Music search query is too long.')
  const url = new URL('/v1.0/content/search_all.do', API)
  url.search = new URLSearchParams({
    text: term,
    pageNo: '1',
    pageSize: String(LIMIT),
    isCopyright: '1',
    sort: '1',
    searchSwitch: JSON.stringify({ song: 1 }),
  }).toString()
  const page = results.safeParse(parseMusicWebJson(await musicWebBytes(url, NAME, HEADERS, 1024 * 1024), NAME))
  if (!page.success) throw webMusicUnavailable('malformed_response', 'Migu returned an unexpected search result.')
  const tracks: SearchTrack[] = []
  for (const entry of page.data.songResultData?.result ?? []) {
    const row = hit.safeParse(entry)
    if (!row.success || !row.data.rateFormats.some((f) => f.formatType === 'PQ' && f.resourceType === '2')) continue
    const { contentId, copyrightId, name, singers, albums } = row.data
    tracks.push({
      id: `${copyrightId}-${contentId}`,
      title: name.trim(),
      artists: singers.map((s) => s.name.trim()).filter(Boolean),
      album: albums[0]?.name.trim() || undefined,
    })
  }
  return tracks.filter((t) => t.title)
}

async function resolveMigu(trackId: string) {
  const [, copyrightId, contentId] = trackKey.exec(trackId) ?? []
  if (!contentId) throw webMusicUnavailable('provider_unavailable', 'The Migu track ID is invalid.')
  const url = new URL('/strategy/listen-url/h5/v2.4', API)
  url.search = new URLSearchParams({
    contentId,
    copyrightId,
    resourceType: '2',
    netType: '01',
    toneFlag: 'PQ',
    scene: '',
    lowerQualityContentId: contentId,
  }).toString()
  const bytes = decodeMiguAnswer(await musicWebBytes(url, NAME, HEADERS, 256 * 1024))
  const answer = listen.safeParse(parseMusicWebJson(bytes, NAME))
  if (!answer.success) throw webMusicUnavailable('malformed_response', 'Migu returned an unexpected audio answer.')
  const data = answer.data.data
  if (answer.data.code !== '000000' || !data) {
    throw webMusicUnavailable('provider_unavailable', 'Migu did not authorize a complete song file.')
  }
  const file = musicWebAudioUrl(data.url, ['migu.cn'])
  if (data.song.contentId !== contentId || data.audioFormatType !== 'PQ' || !file) {
    throw webMusicUnavailable('provider_unavailable', 'Migu did not provide the requested song file.')
  }
  return musicWebAudio(
    file,
    NAME,
    ORIGIN,
    (length) => Math.abs((length * 8) / PQ_BITS_PER_SECOND - data.song.duration) <= 3,
  )
}

export const miguMusicPlatform = anonymousMusicPlatform('migu', NAME, resolveMigu)
