import type { MusicPlatform, MusicPlatformSession, SearchTrack } from '../ports'
import { readAccount } from './auth'
import {
  eapiRequest,
  neteaseError,
  type PlaybackAccountProblem,
  readPlaybackAccountProblem,
  weapiRequest,
} from './client'
import { toTrack } from './mapper'
import { authorize, resolveResource } from './resource'
import type { NeteasePrivilege, NeteaseSong } from './types'

export const neteaseMusicPlatform: MusicPlatform = {
  id: 'netease',
  directMediaHost: 'music.126.net',
  browser: {
    signIn: 'https://music.163.com/',
    fromCookies(read) {
      const jar = read('music.163.com')
      return jar.MUSIC_U ? Object.entries(jar).map(([name, value]) => `${name}=${value}`) : null
    },
  },
  open(account): MusicPlatformSession {
    const cookies = account === null ? [] : parseCredentials(account)
    let playbackAccount: Promise<PlaybackAccountProblem> | undefined
    const accountProblem = () => (playbackAccount ??= readPlaybackAccountProblem(cookies).catch(() => null))
    return {
      account: () => readAccount(cookies),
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

export async function search(account: unknown, query: string): Promise<SearchTrack[]> {
  const term = query.trim()
  if (!term) return []
  if (term.length > 300) throw new Error('Music search query is too long.')
  const cookies = account == null ? [] : parseCredentials(account)
  const id = /^(?:netease:(?:track:)?)?([1-9]\d{0,15})$/.exec(term)?.[1]
  if (id) {
    if (!Number.isSafeInteger(Number(id))) throw new Error('Netease track id is invalid.')
    const { body } = await weapiRequest<{ code?: number; songs?: NeteaseSong[]; privileges?: NeteasePrivilege[] }>(
      '/weapi/v3/song/detail',
      { c: JSON.stringify([{ id: Number(id) }]) },
      cookies,
    )
    if (body.code !== 200) throw new Error(neteaseError('Netease track lookup failed', body))
    const privileges = new Map((body.privileges ?? []).map((privilege) => [privilege.id, privilege]))
    return authorize(
      cookies,
      (body.songs ?? [])
        .filter((song) => String(song.id) === id)
        .flatMap((song) => toTrack(song, song.privilege ?? privileges.get(song.id)) ?? []),
    )
  }
  const { body } = await eapiRequest<{ code?: number; result?: { songs?: NeteaseSong[] } }>(
    '/api/cloudsearch/pc',
    { s: term, type: 1, limit: 30, offset: 0, total: true },
    cookies,
  )
  if (body.code !== 200) throw new Error(neteaseError('Netease track search failed', body))
  return authorize(
    cookies,
    (body.result?.songs ?? []).flatMap((song) => toTrack(song) ?? []),
  )
}
