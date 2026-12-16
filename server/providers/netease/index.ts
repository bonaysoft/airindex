import type { ImportedMusicTrack, MusicPlatform, MusicPlatformSession } from '../ports'
import { neteaseAuth, readAccount } from './auth'
import {
  eapiRequest,
  hasExpiredMusicMembership,
  neteaseError,
  type PlaybackAccountProblem,
  readPlaybackAccountProblem,
  weapiRequest,
} from './client'
import { findProfile, getReleases, listPlaylists, listTracks } from './library'
import { toTrack } from './mapper'
import { checkTrackAvailability, resolveResource } from './resource'
import type { NeteaseSong } from './types'

export { encryptEapi, encryptXeapi } from './crypto'

export const neteaseMusicPlatform: MusicPlatform = {
  id: 'netease',
  capabilities: ['profiles', 'download'],
  accountAuth: neteaseAuth,
  open(account): MusicPlatformSession {
    const cookies = account === null ? [] : parseCredentials(account)
    let playbackAccount: Promise<PlaybackAccountProblem> | undefined
    const accountProblem = () => (playbackAccount ??= readPlaybackAccountProblem(cookies).catch(() => null))
    return {
      findProfile: (input) => findProfile(cookies, input),
      listPlaylists: (profileId) => listPlaylists(cookies, profileId),
      listTracks: (playlistId) => listTracks(cookies, playlistId),
      getReleases: (releaseIds) => getReleases(cookies, releaseIds),
      account: () => readAccount(cookies),
      membershipExpired: () => hasExpiredMusicMembership(cookies),
      checkTrackAvailability: (trackIds) => checkTrackAvailability(cookies, trackIds, accountProblem),
      resolve: (input) => resolveResource(cookies, input, accountProblem),
    }
  },
}

function parseCredentials(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new Error('Netease account credentials are invalid.')
  }
  return value
}

export interface SearchTrack {
  id: string
  title: string
  artists: string[]
  album?: string
  durationMs?: number
  coverUrl: string | null
  release: ImportedMusicTrack['release']
}

export async function search(account: unknown, query: string): Promise<SearchTrack[]> {
  const term = query.trim()
  if (!term) return []
  if (term.length > 300) throw new Error('Music search query is too long.')
  const cookies = account == null ? [] : parseCredentials(account)
  const id = /^(?:netease:(?:track:)?)?([1-9]\d{0,15})$/.exec(term)?.[1]
  let songs: NeteaseSong[]
  if (id) {
    if (!Number.isSafeInteger(Number(id))) throw new Error('Netease track id is invalid.')
    const { body } = await weapiRequest<{ code?: number; songs?: NeteaseSong[] }>(
      '/weapi/v3/song/detail',
      { c: JSON.stringify([{ id: Number(id) }]) },
      cookies,
    )
    if (body.code !== 200) throw new Error(neteaseError('Netease track lookup failed', body))
    songs = (body.songs ?? []).filter((song) => String(song.id) === id)
  } else {
    const { body } = await eapiRequest<{ code?: number; result?: { songs?: NeteaseSong[] } }>(
      '/api/cloudsearch/pc',
      { s: term, type: 1, limit: 30, offset: 0, total: true },
      cookies,
    )
    if (body.code !== 200) throw new Error(neteaseError('Netease track search failed', body))
    songs = body.result?.songs ?? []
  }
  return songs.flatMap((song) => {
    const track = toTrack(song)
    if (!track) return []
    return [
      {
        id: track.externalId,
        title: track.title,
        artists: track.artists,
        album: song.al?.name || undefined,
        durationMs: track.durationMs ?? undefined,
        coverUrl: track.coverUrl,
        release: track.release,
      },
    ]
  })
}
