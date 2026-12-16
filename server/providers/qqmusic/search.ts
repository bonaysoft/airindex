import { z } from 'zod'

import { musicWebJson } from '../music-web-platform'
import type { MusicDownloadQuality, SearchTrack } from '../ports'
import { MusicResourceUnavailableError } from '../ports'
import {
  musicCredentials,
  QQ_MUSIC_ORIGIN,
  type QqMusicConnection,
  qqMusicCall,
  qqMusicConnection,
  qqMusicUnavailable,
  songMid,
} from './client'
import { FILES } from './resource'

const song = z.object({
  mid: songMid,
  name: z.string().trim().min(1),
  title: z.string().trim().optional(),
  singer: z.array(z.object({ name: z.string().trim() })),
  album: z.object({ name: z.string().trim() }).nullish(),
  interval: z.number().positive().nullish(),
  file: z.object({ media_mid: songMid }).catchall(z.unknown()).nullish().catch(null),
})
const desktop = z.object({ body: z.object({ song: z.object({ list: z.array(z.unknown()) }) }) })
const suggestions = z.object({
  code: z.literal(0),
  data: z.object({ song: z.object({ itemlist: z.array(z.unknown()) }) }),
})
const suggestion = z.object({ mid: songMid, name: z.string().trim().min(1), singer: z.string() })

type Recording = SearchTrack & { files?: Partial<Record<MusicDownloadQuality, string>> }

function recording(value: unknown): Recording | null {
  const track = song.safeParse(value).data
  if (!track) return null
  return {
    files: files(track.file),
    id: track.mid,
    title: track.title || track.name,
    artists: track.singer.map(({ name }) => name).filter(Boolean),
    album: track.album?.name || undefined,
    durationMs: track.interval ? Math.round(track.interval * 1000) : undefined,
  }
}

const QUALITIES = Object.keys(FILES) as MusicDownloadQuality[]
const AUTHORIZATION_BATCH = 50
const playback = z.object({
  midurlinfo: z.array(
    z.object({
      result: z.number().int(),
      purl: z.string(),
      pneed: z.number().int().optional(),
      pneedbuy: z.number().int().optional(),
    }),
  ),
})

function files(file: z.infer<typeof song>['file']): Recording['files'] {
  if (!file) return undefined
  return Object.fromEntries(
    QUALITIES.flatMap((quality) => {
      const { prefix, extension, size } = FILES[quality]
      const bytes = file[size]
      return typeof bytes === 'number' && bytes > 0 ? [[quality, `${prefix}${file.media_mid}.${extension}`]] : []
    }),
  )
}

// [spec: music/search-retrievable]
async function retrievable(connection: QqMusicConnection, tracks: Recording[]): Promise<SearchTrack[]> {
  const wanted = tracks.flatMap((track) =>
    connection.account
      ? Object.entries(track.files ?? {}).map(([quality, filename]) => ({ mid: track.id, quality, filename }))
      : [],
  )
  const granted = new Set<string>()
  const guid = crypto.randomUUID().replaceAll('-', '')
  for (let start = 0; start < wanted.length; start += AUTHORIZATION_BATCH) {
    const batch = wanted.slice(start, start + AUTHORIZATION_BATCH)
    const answer = playback.safeParse(
      await qqMusicCall(
        'music.vkey.GetVkey',
        'UrlGetVkey',
        {
          guid,
          uin: connection.account?.musicId,
          songmid: batch.map(({ mid }) => mid),
          songtype: batch.map(() => 0),
          filename: batch.map(({ filename }) => filename),
          ctx: 0,
        },
        connection,
        'app',
      ),
    )
    if (!answer.success)
      throw qqMusicUnavailable('malformed_response', 'QQ Music did not authorize the search results.')
    for (const item of answer.data.midurlinfo) {
      if (item.result !== 0 || item.pneed || item.pneedbuy || !item.purl) continue
      granted.add(item.purl.split('?')[0]!.split('/').pop()!)
    }
  }
  return tracks.map(({ files: offered, ...track }) => ({
    ...track,
    qualities: QUALITIES.filter((quality) => {
      const filename = offered?.[quality]
      return filename !== undefined && granted.has(filename)
    }),
  }))
}

async function detail(connection: QqMusicConnection, mid: string) {
  const data = await qqMusicCall('music.pf_song_detail_svr', 'get_song_detail_yqq', { song_mid: mid }, connection)
  const track = recording(z.object({ track_info: z.unknown() }).safeParse(data).data?.track_info)
  return track?.id === mid ? track : null
}

async function suggest(term: string, connection: QqMusicConnection): Promise<Recording[]> {
  const url = new URL('https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg')
  url.searchParams.set('key', term)
  url.searchParams.set('format', 'json')
  const data = suggestions.safeParse(await musicWebJson(url, 'QQ Music', QQ_MUSIC_ORIGIN)).data
  if (!data) throw qqMusicUnavailable('malformed_response', 'QQ Music returned an invalid suggestion list.')
  const tracks = new Map<string, Recording>()
  for (const value of data.data.song.itemlist) {
    const item = suggestion.safeParse(value).data
    if (!item || tracks.has(item.mid)) continue
    tracks.set(item.mid, {
      id: item.mid,
      title: item.name,
      artists: item.singer
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean),
    })
    if (tracks.size === 4) break
  }
  return Promise.all(
    [...tracks.values()].map(async (track) => (await detail(connection, track.id).catch(() => null)) ?? track),
  )
}

export async function searchQQ(account: unknown, q: string): Promise<SearchTrack[]> {
  const term = q.trim()
  if (!term) return []
  if (term.length > 300) throw new Error('Music search query is too long.')
  const connection = qqMusicConnection(musicCredentials.safeParse(account).data ?? null)
  return retrievable(connection, await find(connection, term))
}

async function find(connection: QqMusicConnection, term: string): Promise<Recording[]> {
  const id = /^qqmusic:(?:track:)?([a-zA-Z0-9]{14})$/.exec(term)?.[1] ?? /^00[a-zA-Z0-9]{12}$/.exec(term)?.[0]
  const catalogue = qqMusicConnection(null)
  if (id) {
    const track = await detail(catalogue, id)
    return track ? [track] : []
  }
  if (connection.account) {
    const result = await qqMusicCall(
      'music.search.SearchCgiService',
      'DoSearchForQQMusicDesktop',
      { query: term, search_type: 0, page_num: 1, num_per_page: 30, highlight: 0 },
      connection,
    ).catch((error: unknown) => {
      if (!(error instanceof MusicResourceUnavailableError)) throw error
      const { reason, providerCode } = error.availability
      if (reason === 'rate_limited' || reason === 'risk_control' || providerCode === '429' || providerCode === '403')
        throw error
      return null
    })
    const rows = desktop.safeParse(result).data?.body.song.list ?? []
    const tracks = new Map<string, Recording>()
    for (const row of rows.slice(0, 30)) {
      const track = recording(row)
      if (track) tracks.set(track.id, track)
    }
    if (tracks.size) return [...tracks.values()]
  }
  return suggest(term, catalogue)
}
