import { expect, test, vi } from 'vitest'
import { identity } from '../../../shared/identity'
import type { C } from '../../auth'
import { directory, music } from '../../definitions'
import { withExit } from '../../network'

const song = { id: '42', name: 'Song', title: 'Song' }
const fixtures: Record<string, [string, unknown, string?]> = {
  netease: ['interface.music.163.com', { code: 200, result: { songs: [{ id: 42, name: 'Song' }] } }],
  qqmusic: [
    'c.y.qq.com',
    { code: 0, data: { song: { itemlist: [{ mid: '00112233445566', name: 'Song', singer: 'Artist' }] } } },
    '00112233445566',
  ],
  kuwo: ['search.kuwo.cn', { abslist: [{ MUSICRID: 'MUSIC_42', SONGNAME: 'Song' }] }],
  kugou: ['songsearch.kugou.com', { data: { lists: [{ FileHash: '42', SongName: 'Song' }] } }],
  migu: ['c.musicapp.migu.cn', { songResultData: { result: [{ contentId: 42, name: 'Song' }] } }],
  qianqian: ['music.91q.com', { data: { typeTrack: [{ TSID: '42', title: 'Song' }] } }],
  bilibili: ['api.bilibili.com', { data: { result: [{ bvid: '42', title: '<em>Song</em>' }] } }],
  '5sing': ['search.5sing.kugou.com', { list: [{ songId: 42, typeEname: 'yc', songName: 'Song' }] }, 'yc-42'],
  streetvoice: [
    'streetvoice.com',
    '<ul class="list-group-song"><h4><a href="/user/songs/42/">Song</a></h4><h5>Artist</h5></ul>',
  ],
  bodian: ['bd-api.kuwo.cn', { data: { resultList: [{ musicId: 42, name: 'Song' }] } }],
  soda: ['api.qishui.com', { result_groups: [{ data: [{ entity: { track: song } }] }] }],
  moov: [
    'search-hk.moov-music.com',
    { dataObject: { primarySearch: [{ productId: '42', productTitle: 'Song', productType: 'AUDIO' }] } },
  ],
  jiosaavn: ['www.jiosaavn.com', { results: [song] }],
  joox: ['cache.api.joox.com', { tracks: [[song]] }],
  apple: [
    'itunes.apple.com',
    { results: [{ trackId: 42, trackName: 'Song', previewUrl: 'https://example.com/clip.mp3' }] },
  ],
  spotify: ['api.spotify.com', { tracks: { items: [song] } }],
  deezer: ['api.deezer.com', { data: [{ ...song, preview: 'https://example.com/clip.mp3' }] }],
  qobuz: ['www.qobuz.com', { tracks: { items: [song] } }],
  tidal: ['openapi.tidal.com', { data: [{ id: '42' }], included: [{ id: '42', attributes: song }] }],
  suno: ['studio-api-prod.suno.com', { feed: { items: [{ content_type: 'clip', content_item: song }] } }],
  youtube: ['www.googleapis.com', { items: [{ id: { videoId: '42' }, snippet: song }] }],
  soundcloud: ['api.soundcloud.com', [{ ...song, downloadable: false }]],
  audius: ['api.audius.co', { data: [{ ...song, is_downloadable: true, is_download_gated: true }] }],
  jamendo: [
    'api.jamendo.com',
    { results: [{ ...song, audiodownload_allowed: false, audiodownload: 'https://api.jamendo.com/test.mp3' }] },
  ],
  ccmixter: ['ccmixter.org', [{ upload_id: 42, upload_name: 'Song', files: [] }]],
  fma: [
    'freemusicarchive.org',
    `<div data-track-info='{"id":"42","title":"Song","playbackUrl":"https://example.com/stream"}'>`,
  ],
  wikimediacommons: ['commons.wikimedia.org', { query: { pages: [{ pageid: 42, title: 'File:Song' }] } }],
  opengameart: ['opengameart.org', '<span class="art-preview-title"><a href="/content/42">Song</a></span>'],
}

test('[spec: music-1/catalogues] all platforms keep their instance, credential requirements and exit', async () => {
  expect(directory).toHaveLength(28)
  expect(directory.map((d) => d.id).sort()).toEqual(Object.keys(fixtures).sort())
  const direct = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected direct request'))
  try {
    await Promise.all(
      directory.map(async ({ id }) => {
        const [host, payload, expected = '42'] = fixtures[id]
        const definition = music(id)
        const tunnel = vi.fn(async (url: string) => {
          if (new URL(url).hostname !== host) throw new Error('unexpected provider')
          return typeof payload === 'string' ? new Response(payload) : Response.json(payload)
        })
        const c = { env: { EXIT_TEST: { fetch: tunnel } } } as unknown as C
        if (definition.required) {
          await expect(definition.search(null, 'Song')).rejects.toMatchObject({
            availability: { reason: 'authentication_required' },
          })
          expect(tunnel).not.toHaveBeenCalled()
        }
        const keys = definition.required
          ? Object.fromEntries(definition.fields.map((field) => [field, 'fixture-key']))
          : null
        const tracks = await withExit(c, 'test', () => definition.search(keys, 'Song'))
        expect(tracks, id).toMatchObject([{ id: expected, title: 'Song' }])
        expect(new URL(tunnel.mock.calls[0][0]).hostname).toBe(host)
        expect(identity('instance-a', tracks[0].id)).not.toBe(identity('instance-b', expected))
        expect(JSON.stringify(tracks)).not.toContain('fixture-key')
        if (!['netease', 'qqmusic', 'kuwo'].includes(id)) {
          expect(tracks[0].qualities).toEqual([])
          expect(tracks[0].verified).toBeUndefined()
          await expect(
            definition.platform.open(keys).resolve({ trackId: expected, quality: 'standard' }),
          ).rejects.toThrow()
        }
      }),
    )
    expect(direct).not.toHaveBeenCalled()
  } finally {
    direct.mockRestore()
  }
})
test('[spec: music-1/evidence] failed authenticated search stays on its own endpoint', async () => {
  const request = vi.fn(async () => new Response(null, { status: 401 }))
  const c = { env: { EXIT_TEST: { fetch: request } } } as unknown as C
  await expect(withExit(c, 'test', () => music('spotify').search({ token: 'fixture' }, 'Song'))).rejects.toMatchObject({
    availability: { reason: 'authentication_required' },
  })
  expect(request).toHaveBeenCalledTimes(1)
})
test.each(['text/html', 'audio/mpeg', 'redirect', 'valid'])(
  '[spec: music-1/authorization] download authorization checks %s',
  async (mode) => {
    const request = vi.fn(async (url: string, init: RequestInit) => {
      if (url.includes('/v3.0/tracks/'))
        return Response.json({
          results: [{ ...song, audiodownload_allowed: true, audiodownload: 'https://api.jamendo.com/file' }],
        })
      expect(init.redirect).toBe('manual')
      if (mode === 'redirect') return Response.redirect('https://example.org/media')
      return new Response(mode === 'valid' ? 'ID3abcdefghi' : '<html>sign in</html>', {
        headers: { 'Content-Type': mode === 'valid' ? 'audio/mpeg' : mode, 'Content-Length': '9000' },
      })
    })
    const c = { env: { EXIT_TEST: { fetch: request } } } as unknown as C
    const d = music('jamendo')
    const keys = { clientId: 'fixture' }
    const [track] = await withExit(c, 'test', () => d.search(keys, 'Song'))
    expect(request).toHaveBeenCalledTimes(2)
    expect(track.qualities).toEqual(mode === 'valid' ? ['standard'] : [])
    const session = d.platform.open(keys)
    const input = { trackId: track.id, verified: track.verified }
    await expect(session.resolve({ ...input, quality: 'lossless' })).rejects.toThrow()
    if (mode === 'valid')
      await expect(session.resolve({ ...input, quality: 'standard' })).resolves.toMatchObject({
        extension: 'mp3',
        contentLength: 9000,
      })
  },
)

test('[spec: music-1/evidence] loss of the selected tunnel during file verification fails the source', async () => {
  const request = vi.fn(async (url: string) =>
    url.includes('/v3.0/tracks/')
      ? Response.json({
          results: [{ ...song, audiodownload_allowed: true, audiodownload: 'https://api.jamendo.com/file' }],
        })
      : new Response(null, { status: 503 }),
  )
  const c = { env: { EXIT_TEST: { fetch: request } } } as unknown as C
  await expect(
    withExit(c, 'test', () => music('jamendo').search({ clientId: 'fixture' }, 'Song')),
  ).rejects.toMatchObject({ status: 502 })
  expect(request).toHaveBeenCalledTimes(2)
})
