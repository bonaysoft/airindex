import { afterEach, describe, expect, it, vi } from 'vitest'
import { searchQQ } from './search'

const mid = '0039MnYb0qxYhV'
const account = { musicId: '123', musicKey: 'test-only', expiresAt: null }
const song = {
  mid,
  id: 97773,
  file: { media_mid: '000vEqEm3Jy8Ot' },
  name: '晴天',
  singer: [{ name: '周杰伦' }],
  album: { name: '叶惠美' },
  interval: 269,
}
const track = { id: mid, title: '晴天', artists: ['周杰伦'], album: '叶惠美', durationMs: 269000, qualities: [] }
const rpc = (data: unknown) => Response.json({ code: 0, req: { code: 0, data } })
const desktop = (list: unknown[]) => rpc({ body: { song: { list } } })
const publicSongs = (itemlist: unknown[]) => Response.json({ code: 0, data: { song: { itemlist } } })

afterEach(() => vi.unstubAllGlobals())

describe('QQ Music search', () => {
  it('uses song MIDs for playback, removes duplicate or malformed hits and keeps the singer order', async () => {
    const duet = { ...song, mid: '001RkhxD1qzbNx', singer: [{ name: '甲' }, { name: '乙' }], title: '晴天 (Live)' }
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(desktop([song, { ...song, mid: 'invalid' }, song, duet]))
    vi.stubGlobal('fetch', fetch)
    expect(await searchQQ(account, ' 晴天 ')).toEqual([
      track,
      { ...track, id: duet.mid, artists: ['甲', '乙'], title: duet.title },
    ])
    const body = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))
    expect(body.req).toMatchObject({ method: 'DoSearchForQQMusicDesktop', param: { query: '晴天', search_type: 0 } })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('uses public suggestions without forwarding cookies and retains a basic hit if its metadata fails', async () => {
    const next = '001RkhxD1qzbNx'
    const hit = { mid, name: '晴天', singer: '周杰伦' }
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(desktop([]))
      .mockResolvedValueOnce(publicSongs([hit, hit, { mid: 'bad' }, { mid: next, name: '歌', singer: '甲 / 乙' }]))
      .mockResolvedValueOnce(rpc({ track_info: song }))
      .mockRejectedValueOnce(new Error('Offline'))
    vi.stubGlobal('fetch', fetch)
    const term = '晴天 & +?'
    expect(await searchQQ(account, term)).toEqual([
      track,
      { id: next, title: '歌', artists: ['甲', '乙'], qualities: [] },
    ])
    const [url, init] = fetch.mock.calls[1]!
    expect(new URL(String(url)).searchParams.get('key')).toBe(term)
    expect(new Headers(init?.headers).has('cookie')).toBe(false)
    expect(fetch).toHaveBeenCalledTimes(4)
  })

  it.each([401, 502])('falls back to anonymous song lookup after a desktop %i', async (status) => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response(null, { status }))
      .mockResolvedValueOnce(publicSongs([{ mid, name: '晴天', singer: '周杰伦' }]))
      .mockResolvedValueOnce(rpc({ track_info: song }))
    vi.stubGlobal('fetch', fetch)
    expect(await searchQQ(account, '晴天')).toEqual([track])
    for (const [, init] of fetch.mock.calls.slice(1)) {
      expect(new Headers(init?.headers).has('cookie')).toBe(false)
      expect(String(init?.body)).not.toContain(account.musicKey)
    }
  })

  it('does not fall back when the desktop service explicitly refuses access', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(new Response(null, { status: 403 }))
    vi.stubGlobal('fetch', fetch)
    await expect(searchQQ(account, '晴天')).rejects.toMatchObject({ availability: { reason: 'risk_control' } })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('resolves exact identifiers through detail and rejects mismatched recordings', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(rpc({ track_info: song }))
      .mockResolvedValueOnce(rpc({ track_info: song }))
    vi.stubGlobal('fetch', fetch)
    expect(await searchQQ(null, `qqmusic:track:${mid}`)).toEqual([track])
    expect(await searchQQ(null, '001RkhxD1qzbNx')).toEqual([])
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)).req.param).toEqual({ song_mid: mid })
  })

  it('[spec: music/search-retrievable] offers each song only at the files the account may retrieve', async () => {
    const free = { ...song, file: { media_mid: 'free0000000001', size_128mp3: 1, size_320mp3: 2, size_flac: 3 } }
    const paid = { ...song, mid: '001RkhxD1qzbNx', file: { media_mid: 'paid0000000001', size_128mp3: 1, size_flac: 0 } }
    const trial = { ...song, mid: '002RkhxD1qzbNx', file: { media_mid: 'tria0000000001', size_128mp3: 1 } }
    const granted = (filename: string) => ({ songmid: mid, result: 0, purl: `${filename}?vkey=fake` })
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(desktop([free, paid, trial]))
      .mockResolvedValueOnce(
        rpc({
          midurlinfo: [
            granted('M500free0000000001.mp3'),
            granted('M800free0000000001.mp3'),
            { songmid: mid, result: 104003, purl: '' },
            { songmid: paid.mid, result: 104003, purl: '' },
            { ...granted('M500tria0000000001.mp3'), pneed: 1 },
          ],
        }),
      )
    vi.stubGlobal('fetch', fetch)
    expect((await searchQQ(account, '晴天')).map(({ id, qualities }) => [id, qualities])).toEqual([
      [mid, ['standard', 'exhigh']],
      [paid.mid, []],
      [trial.mid, []],
    ])
    const body = JSON.parse(String(fetch.mock.calls[1]?.[1]?.body))
    expect(body.req).toMatchObject({ method: 'UrlGetVkey', param: { uin: account.musicId } })
    expect(body.req.param.filename).toEqual([
      'M500free0000000001.mp3',
      'M800free0000000001.mp3',
      'F000free0000000001.flac',
      'M500paid0000000001.mp3',
      'M500tria0000000001.mp3',
    ])
  })

  it('names the QQ Music call that refused a search', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(desktop([{ ...song, file: { media_mid: 'free0000000001', size_128mp3: 1 } }]))
      .mockResolvedValueOnce(Response.json({ code: 0, req: { code: 104009, data: {} } }))
    vi.stubGlobal('fetch', fetch)
    await expect(searchQQ(account, '晴天')).rejects.toMatchObject({
      message: 'QQ Music refused music.vkey.GetVkey.UrlGetVkey.',
      availability: { providerCode: '104009', providerDetails: { call: 'music.vkey.GetVkey.UrlGetVkey' } },
    })
  })

  it('[spec: music/search-retrievable] offers nothing to retrieve without a signed-in account', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(rpc({ track_info: { ...song, file: { media_mid: 'free0000000001', size_128mp3: 1 } } }))
    vi.stubGlobal('fetch', fetch)
    expect(await searchQQ(null, mid)).toEqual([track])
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('distinguishes a genuine miss from a malformed reply or an upstream refusal', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(publicSongs([]))
      .mockResolvedValueOnce(Response.json({ code: 0, data: {} }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
    vi.stubGlobal('fetch', fetch)
    expect(await searchQQ(null, '   ')).toEqual([])
    expect(await searchQQ(null, 'miss')).toEqual([])
    await expect(searchQQ(null, 'music')).rejects.toMatchObject({ availability: { reason: 'malformed_response' } })
    await expect(searchQQ(account, 'music')).rejects.toMatchObject({ availability: { reason: 'rate_limited' } })
    expect(fetch).toHaveBeenCalledTimes(3)
  })
})
