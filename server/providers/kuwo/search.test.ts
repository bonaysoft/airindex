import { afterEach, expect, it, vi } from 'vitest'
import { kuwoMusicPlatform } from './index'
import { searchKuwo } from './search'

afterEach(() => vi.unstubAllGlobals())

const account = { accountId: '42', name: 'Listener', cookies: { userid: '42', websid: 'private' }, expiresAt: null }

it('keeps the selected Kuwo version and uses its numeric recording ID for playback [spec: music/search]', async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(
      Response.json({
        abslist: [
          {
            MUSICRID: 'MUSIC_42',
            SONGNAME: 'Song (Live)',
            NAME: 'Song',
            ARTIST: 'A & B',
            ALBUM: 'Concert',
            DURATION: '273',
          },
          { MUSICRID: 'MUSIC_42', SONGNAME: 'Duplicate' },
          { MUSICRID: 'MUSIC_0', SONGNAME: 'Invalid' },
          { MUSICRID: 'MUSIC_43', NAME: ' Studio ', DURATION: 'unknown' },
          { MUSICRID: 'MUSIC_44', NAME: ' ' },
          null,
        ],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ code: 200, data: { rid: 42, duration: 273, payInfo: { cannotDownload: 1 } } }),
    )
  vi.stubGlobal('fetch', fetch)
  const tracks = await searchKuwo(account, ' 林 & 音+乐 ')
  expect(tracks).toEqual([
    { id: '42', title: 'Song (Live)', artists: ['A', 'B'], album: 'Concert', durationMs: 273000 },
    { id: '43', title: 'Studio', artists: [] },
  ])
  const [url, options] = fetch.mock.calls[0]
  const query = new URL(String(url))
  expect(query.origin + query.pathname).toBe('https://search.kuwo.cn/r.s')
  expect(query.searchParams.get('all')).toBe('林 & 音+乐')
  expect(query.searchParams.get('mobi')).toBe('1')
  expect(new Headers(options?.headers).has('Cookie')).toBe(false)
  await expect(
    kuwoMusicPlatform.open(account).resolve({ trackId: tracks[0].id, quality: 'standard' }),
  ).rejects.toMatchObject({ availability: { reason: 'removed_or_unlicensed' } })
  expect(String(fetch.mock.calls[1][0])).toBe('https://wapi.kuwo.cn/api/www/music/musicInfo?mid=42')
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('selects one known Kuwo recording and rejects identity mismatches [spec: music/search]', async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementation(async () =>
      Response.json({ code: 200, data: { rid: 42, duration: 129, name: '晴天', artist: 'A', album: '' } }),
    )
  vi.stubGlobal('fetch', fetch)
  for (const q of ['kuwo:track:42', 'kuwo:42', '42']) {
    await expect(searchKuwo(null, q)).resolves.toEqual([
      { id: '42', title: '晴天', artists: ['A'], durationMs: 129000 },
    ])
  }
  await expect(searchKuwo(null, '43')).rejects.toMatchObject({ availability: { reason: 'malformed_response' } })
})

it('distinguishes an empty catalogue from refused or malformed replies [spec: music/search]', async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ abslist: [] }))
    .mockResolvedValueOnce(Response.json({ code: 200 }))
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
  vi.stubGlobal('fetch', fetch)
  await expect(searchKuwo(null, '  ')).resolves.toEqual([])
  await expect(searchKuwo(null, 'x'.repeat(301))).rejects.toThrow('too long')
  expect(fetch).not.toHaveBeenCalled()
  await expect(searchKuwo(null, 'song')).resolves.toEqual([])
  await expect(searchKuwo(null, 'song')).rejects.toMatchObject({ availability: { reason: 'malformed_response' } })
  await expect(searchKuwo(null, 'song')).rejects.toMatchObject({ availability: { reason: 'rate_limited' } })
})
