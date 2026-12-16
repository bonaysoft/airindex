import { z } from 'zod'
import {
  musicWebAudio,
  musicWebAudioUrl,
  musicWebJson,
  musicWebPlatform,
  webMusicUnavailable,
} from '../music-web-platform'
import type { MusicWebCredentials } from '../music-web-session'
import { kuwoFromCookies } from './auth'
import { API, NAME, ORIGIN, readKuwoTrack } from './catalogue'

const MPEG1_LAYER3_RATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
const MPEG1_SAMPLE_RATES = [44_100, 48_000, 32_000, 0]
const playback = z.object({
  code: z.number().int(),
  success: z.boolean(),
  data: z.object({ url: z.string() }).optional(),
})

async function resolveKuwo(account: MusicWebCredentials, trackId: string) {
  const song = await readKuwoTrack(trackId)
  if (song.payInfo?.cannotDownload) {
    throw webMusicUnavailable('removed_or_unlicensed', 'Kuwo does not allow this song to be downloaded.')
  }
  const address = new URL('/api/v1/www/music/playUrl', API)
  address.search = new URLSearchParams({ mid: trackId, type: 'music', httpsStatus: '1' }).toString()
  const answer = playback.safeParse(await musicWebJson(address, NAME, ORIGIN, account))
  if (!answer.success) throw webMusicUnavailable('malformed_response', 'Kuwo returned an unexpected audio answer.')
  if (!answer.data.success || answer.data.code !== 200 || !answer.data.data?.url) {
    throw webMusicUnavailable('provider_unavailable', 'Kuwo did not authorize a complete song file.', answer.data.code)
  }
  const url = musicWebAudioUrl(answer.data.data.url, ['kuwo.cn'])
  if (!url) throw webMusicUnavailable('provider_unavailable', 'Kuwo did not provide an HTTPS song file.')
  const duration = song.duration
  return musicWebAudio(
    url,
    NAME,
    ORIGIN,
    (length, sample) => {
      const bitrate = constantMp3Bitrate(sample)
      return bitrate !== null && Math.abs((length * 8) / bitrate - duration) <= 2
    },
    16_384,
  )
}

function constantMp3Bitrate(sample: Uint8Array): number | null {
  const hasId3 = sample[0] === 0x49 && sample[1] === 0x44 && sample[2] === 0x33 && sample.length >= 10
  const tagSize = hasId3 ? sample.subarray(6, 10).reduce((size, byte) => size * 128 + (byte & 0x7f), 0) : 0
  const offset = hasId3 ? 10 + tagSize + (sample[5] & 0x10 ? 10 : 0) : 0
  const frame = mpegFrameAt(sample, offset)
  if (!frame) return null
  const next = mpegFrameAt(sample, offset + frame.size)
  return next?.bitrate === frame.bitrate ? frame.bitrate : null
}

function mpegFrameAt(sample: Uint8Array, offset: number) {
  if (offset + 4 > sample.length || sample[offset] !== 0xff || (sample[offset + 1] & 0xfe) !== 0xfa) return null
  const flags = sample[offset + 2]
  const bitrate = MPEG1_LAYER3_RATES[flags >> 4] * 1000
  const rate = MPEG1_SAMPLE_RATES[(flags >> 2) & 3]
  if (!bitrate || !rate) return null
  return { bitrate, size: Math.floor((144 * bitrate) / rate) + ((flags >> 1) & 1) }
}

export const kuwoMusicPlatform = musicWebPlatform(
  'kuwo',
  NAME,
  { signIn: 'https://www.kuwo.cn/', fromCookies: kuwoFromCookies },
  resolveKuwo,
)
