import { musicFetch } from '../../network'
import type { ResolvedMusicResource } from '../ports'
import type { Catalogue, Keys } from './request'

function format(bytes: Uint8Array) {
  const magic = new TextDecoder('latin1').decode(bytes.subarray(0, 12))
  if (magic.startsWith('OggS')) return ['ogg', 'audio/ogg']
  if (magic.startsWith('fLaC')) return ['flac', 'audio/flac']
  if (magic.startsWith('RIFF') && magic.endsWith('WAVE')) return ['wav', 'audio/wav']
  if (magic.startsWith('ID3') || (bytes[0] === 255 && (bytes[1] & 0xe6) === 0xe2)) return ['mp3', 'audio/mpeg']
}
export async function verifyAudio(c: Catalogue, file: string, keys: Keys): Promise<ResolvedMusicResource | undefined> {
  if (!c.media) return
  let url = new URL(file)
  for (let hop = 0; hop < 4; hop++) {
    if (
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      ![c.host, ...c.media].some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`)) ||
      /preview|sample|\/stream\//i.test(url.pathname)
    )
      return
    const headers: Keys = { 'User-Agent': 'AirIndex/1.0 (https://github.com/bonaysoft/airindex)' }
    if (url.hostname === c.host) Object.assign(headers, c.fileHeaders?.(keys))
    const response = await musicFetch(url, {
      headers: { ...headers, Range: 'bytes=0-4095' },
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    })
    const location = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel()
      url = new URL(location, url)
      continue
    }
    const reader = response.body?.getReader()
    if (!reader) return
    try {
      const mime = response.headers.get('content-type')?.split(';')[0] ?? ''
      const length = Number(
        response.status === 206
          ? response.headers.get('content-range')?.match(/^bytes 0-\d+\/(\d+)$/)?.[1]
          : response.headers.get('content-length'),
      )
      if (
        ![200, 206].includes(response.status) ||
        !Number.isSafeInteger(length) ||
        length < 4096 ||
        !/^audio\/|^application\/(ogg|octet-stream)$/.test(mime)
      )
        return
      const prefix = new Uint8Array(12)
      let filled = 0
      while (filled < prefix.length) {
        const { value, done } = await reader.read()
        if (done) return
        prefix.set(value.subarray(0, 12 - filled), filled)
        filled += value.byteLength
      }
      const type = format(prefix)
      if (!type) return
      const [extension, contentType] = type
      return {
        url: url.href,
        headers,
        quality: extension === 'flac' || extension === 'wav' ? 'lossless' : 'standard',
        extension,
        contentType,
        contentLength: length,
      }
    } finally {
      await reader.cancel()
    }
  }
}
