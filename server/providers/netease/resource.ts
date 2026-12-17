import type { MusicDownloadQuality, SearchTrack } from '../ports'
import { MusicResourceUnavailableError, type MusicTrackAvailabilityResult, type ResolvedMusicResource } from '../ports'
import { NETEASE_BASE, neteaseError, type PlaybackAccountProblem, weapiRequest } from './client'
import type { NeteasePlaybackResource } from './types'

type ReadPlaybackAccountProblem = () => Promise<PlaybackAccountProblem>
const SIGN_IN_REQUIRED = 'The Netease account must be authenticated again.'

export async function resolveResource(
  credentials: string[],
  input: { trackId: string; quality: MusicDownloadQuality },
  readAccountProblem: ReadPlaybackAccountProblem,
): Promise<ResolvedMusicResource> {
  if (!/^[1-9]\d*$/.test(input.trackId) || !Number.isSafeInteger(Number(input.trackId)))
    throw new Error('Netease track id is invalid.')
  const item = await getPlaybackResource(credentials, input.trackId, input.quality)
  if (!isFullResource(item)) {
    const accountProblem = isUnavailableTrack(item) ? await readAccountProblem() : null
    const availability = classifyResource(item, accountProblem)
    throw new MusicResourceUnavailableError(availabilityMessage(availability), availability)
  }

  const url = normalizeMediaUrl(item.url)
  const quality = normalizeResolvedQuality(item.level, input.quality)
  const extension = normalizeAudioExtension(item.type, url)
  return {
    url: url.toString(),
    headers: { Referer: `${NETEASE_BASE}/`, 'User-Agent': 'Mozilla/5.0 MusicIndexer/1.0' },
    quality,
    extension,
    contentType: contentTypeForAudioExtension(extension),
    contentLength: typeof item.size === 'number' && item.size >= 0 ? item.size : null,
  }
}

const RANK: Record<MusicDownloadQuality, number> = { standard: 0, exhigh: 1, lossless: 2, hires: 3 }

// [spec: music/search-retrievable]
export async function authorize(credentials: string[], tracks: SearchTrack[]): Promise<SearchTrack[]> {
  const offered = tracks.flatMap((track) => track.qualities ?? [])
  if (!offered.length) return tracks
  const level = offered.reduce((best, quality) => (RANK[quality] > RANK[best] ? quality : best))
  const ids = tracks.filter((track) => track.qualities?.length).map((track) => Number(track.id))
  const response = await weapiRequest<{ code?: number; message?: string; data?: NeteasePlaybackResource[] }>(
    '/weapi/song/enhance/player/url/v1',
    { ids: JSON.stringify(ids), level, encodeType: 'flac' },
    credentials,
  )
  if (response.body.code !== 200) throw new Error(neteaseError('Netease failed to authorize results', response.body))
  const granted = new Map((response.body.data ?? []).map((item) => [String(item.id), item]))
  return tracks.map((track) => {
    const item = granted.get(track.id)
    if (!track.qualities?.length) return track
    if (!isFullResource(item)) return { ...track, qualities: [] }
    const ceiling = RANK[normalizeResolvedQuality(item.level, level)]
    return { ...track, qualities: track.qualities.filter((quality) => RANK[quality] <= ceiling) }
  })
}

async function getPlaybackResource(
  credentials: string[],
  trackId: string,
  quality: MusicDownloadQuality,
): Promise<NeteasePlaybackResource | undefined> {
  const response = await weapiRequest<{ code?: number; message?: string; data?: NeteasePlaybackResource[] }>(
    '/weapi/song/enhance/player/url/v1',
    { ids: JSON.stringify([Number(trackId)]), level: quality, encodeType: 'flac' },
    credentials,
  )
  if (response.body.code !== 200) {
    const result = classifyResource({ code: response.body.code }, null)
    if (result.status === 'unknown') throw new MusicResourceUnavailableError(availabilityMessage(result), result)
    throw new Error(neteaseError('Netease failed to resolve track', response.body))
  }
  return response.body.data?.find((item) => String(item.id) === trackId)
}

function isFullResource(item: NeteasePlaybackResource | undefined): item is NeteasePlaybackResource & { url: string } {
  return Boolean(item?.url && item.code === 200 && !item.freeTrialInfo)
}

function isUnavailableTrack(item: NeteasePlaybackResource | undefined): boolean {
  return item?.code === 404 && !item.url
}

function classifyResource(
  item: NeteasePlaybackResource | undefined,
  accountProblem: PlaybackAccountProblem,
): MusicTrackAvailabilityResult {
  if (!item) return { status: 'unknown', reason: 'malformed_response', providerCode: null, providerDetails: {} }
  const providerCode = item.code === undefined ? null : String(item.code)
  const providerDetails = Object.fromEntries(
    Object.entries({
      fee: item.fee,
      payed: item.payed,
      level: item.level,
      freeTrial: Boolean(item.freeTrialInfo),
      st: item.st,
      toast: item.toast,
    }).filter((entry): entry is [string, string | number | boolean | null] => entry[1] !== undefined),
  )
  if (item.code === 429) return { status: 'unknown', reason: 'rate_limited', providerCode, providerDetails }
  if (item.code === 403 || item.code === -460 || item.code === -462)
    return { status: 'unknown', reason: 'risk_control', providerCode, providerDetails }
  if (item.code === 401 || accountProblem === 'authentication_required') {
    return { status: 'unknown', reason: 'authentication_required', providerCode, providerDetails }
  }
  if (item.freeTrialInfo) return { status: 'unavailable', reason: 'trial_only', providerCode, providerDetails }
  if (item.fee === 4 && !item.payed)
    return { status: 'unavailable', reason: 'purchase_required', providerCode, providerDetails }
  if (accountProblem === 'membership_expired' && isUnavailableTrack(item)) {
    return {
      status: 'unavailable',
      reason: 'membership_required',
      providerCode,
      providerDetails: { ...providerDetails, membershipExpired: true },
    }
  }
  if (item.fee === 1 && !item.payed)
    return { status: 'unavailable', reason: 'membership_required', providerCode, providerDetails }
  if (item.toast) return { status: 'unavailable', reason: 'region_restricted', providerCode, providerDetails }
  if (!isUnavailableTrack(item) && typeof item.st === 'number' && item.st < 0) {
    return { status: 'unavailable', reason: 'removed_or_unlicensed', providerCode, providerDetails }
  }
  return { status: 'unavailable', reason: 'provider_unavailable', providerCode, providerDetails }
}

function availabilityMessage(result: MusicTrackAvailabilityResult): string {
  if (result.providerDetails.membershipExpired === true) return 'The Netease music membership has expired.'
  if (result.reason === 'membership_required') return 'A Netease membership is required for this track.'
  if (result.reason === 'purchase_required') return 'This Netease track must be purchased separately.'
  if (result.reason === 'trial_only') return 'Netease only returned a trial preview for this track.'
  if (result.reason === 'region_restricted') return 'This Netease track is unavailable in the current region.'
  if (result.reason === 'removed_or_unlicensed') return 'This Netease track was removed or is unlicensed.'
  if (result.reason === 'authentication_required') return SIGN_IN_REQUIRED
  if (result.reason === 'risk_control') return 'Netease refused the playback request.'
  if (result.reason === 'rate_limited') return 'Netease is receiving too many requests.'
  return 'The full Netease track is not available for this account.'
}

function normalizeResolvedQuality(
  level: string | null | undefined,
  requested: MusicDownloadQuality,
): MusicDownloadQuality {
  if (level === 'standard' || level === 'exhigh' || level === 'lossless' || level === 'hires') return level
  if (level === 'higher') return 'standard'
  return requested
}

const mainlandMediaNode = /^m([78])\d{2}\./

function normalizeMediaUrl(value: string): URL {
  const url = new URL(value)
  const hostname = url.hostname.toLowerCase()
  const trustedHost =
    hostname === 'music.126.net' ||
    hostname.endsWith('.music.126.net') ||
    hostname === 'music.163.com' ||
    hostname.endsWith('.music.163.com')
  if (!trustedHost || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    throw new Error('Netease returned an untrusted media URL.')
  }
  if (url.port && url.port !== '80' && url.port !== '443') throw new Error('Netease returned an untrusted media URL.')
  url.protocol = 'https:'
  url.hostname = hostname.replace(mainlandMediaNode, 'm$101.')
  url.port = ''
  url.username = ''
  url.password = ''
  return url
}

function normalizeAudioExtension(value: string | null | undefined, url: URL): string {
  const extension = value?.toLowerCase()
  if (extension && /^[a-z0-9]{2,5}$/.test(extension)) return extension
  const pathnameExtension = url.pathname.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase()
  if (pathnameExtension) return pathnameExtension
  throw new Error('Netease returned a music resource without a usable format.')
}

function contentTypeForAudioExtension(extension: string): string | null {
  if (extension === 'mp3') return 'audio/mpeg'
  if (extension === 'flac') return 'audio/flac'
  if (extension === 'aac') return 'audio/aac'
  if (extension === 'm4a' || extension === 'm4b' || extension === 'mp4') return 'audio/mp4'
  if (extension === 'ogg' || extension === 'oga' || extension === 'opus') return 'audio/ogg'
  return null
}
