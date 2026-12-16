import { z } from 'zod'
import type { MusicProxy } from '../music-proxy'
import { musicWebJson } from '../music-web-platform'
import type { SearchTrack } from '../ports'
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

const song = z.object({
  mid: songMid,
  name: z.string().trim().min(1),
  title: z.string().trim().optional(),
  singer: z.array(z.object({ name: z.string().trim() })),
  album: z.object({ name: z.string().trim() }).nullish(),
  interval: z.number().positive().nullish(),
})
const desktop = z.object({ body: z.object({ song: z.object({ list: z.array(z.unknown()) }) }) })
const suggestions = z.object({
  code: z.literal(0),
  data: z.object({ song: z.object({ itemlist: z.array(z.unknown()) }) }),
})
const suggestion = z.object({ mid: songMid, name: z.string().trim().min(1), singer: z.string() })

function recording(value: unknown): SearchTrack | null {
  const track = song.safeParse(value).data
  if (!track) return null
  return {
    id: track.mid,
    title: track.title || track.name,
    artists: track.singer.map(({ name }) => name).filter(Boolean),
    album: track.album?.name || undefined,
    durationMs: track.interval ? Math.round(track.interval * 1000) : undefined,
  }
}

async function detail(connection: QqMusicConnection, mid: string) {
  const data = await qqMusicCall('music.pf_song_detail_svr', 'get_song_detail_yqq', { song_mid: mid }, connection)
  const track = recording(z.object({ track_info: z.unknown() }).safeParse(data).data?.track_info)
  return track?.id === mid ? track : null
}

async function suggest(term: string, connection: QqMusicConnection): Promise<SearchTrack[]> {
  const url = new URL('https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg')
  url.searchParams.set('key', term)
  url.searchParams.set('format', 'json')
  const data = suggestions.safeParse(await musicWebJson(url, 'QQ Music', QQ_MUSIC_ORIGIN)).data
  if (!data) throw qqMusicUnavailable('malformed_response', 'QQ Music returned an invalid suggestion list.')
  const tracks = new Map<string, SearchTrack>()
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

export async function searchQQ(account: unknown, q: string, proxy: MusicProxy | null = null): Promise<SearchTrack[]> {
  const term = q.trim()
  if (!term) return []
  if (term.length > 300) throw new Error('Music search query is too long.')
  const connection = qqMusicConnection(musicCredentials.safeParse(account).data ?? null, proxy)
  const id = /^qqmusic:(?:track:)?([a-zA-Z0-9]{14})$/.exec(term)?.[1] ?? /^00[a-zA-Z0-9]{12}$/.exec(term)?.[0]
  const catalogue = qqMusicConnection(null, proxy)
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
    const tracks = new Map<string, SearchTrack>()
    for (const row of rows.slice(0, 30)) {
      const track = recording(row)
      if (track) tracks.set(track.id, track)
    }
    if (tracks.size) return [...tracks.values()]
  }
  return suggest(term, catalogue)
}
