import { afterEach, describe, expect, it, vi } from 'vitest'
import { search } from '.'
import { eapiRequest, weapiRequest } from './client'

vi.mock('./client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./client')>()),
  weapiRequest: vi.fn(),
  eapiRequest: vi.fn(),
}))

const weapi = vi.mocked(weapiRequest)
const eapi = vi.mocked(eapiRequest)

afterEach(() => vi.resetAllMocks())

describe('Netease music search', () => {
  const song = { id: 186016, name: '晴天', ar: [{ name: '周杰伦' }], al: { name: '叶惠美' }, dt: 269000 }
  const track = {
    id: '186016',
    title: '晴天',
    artists: ['周杰伦'],
    album: '叶惠美',
    durationMs: 269000,
    coverUrl: null,
    release: null,
  }
  it('uses a bounded keyword query and only returns identified tracks', async () => {
    eapi.mockResolvedValueOnce({ body: { code: 200, result: { songs: [{ name: 'missing id' }, song] } }, cookies: [] })
    expect(await search(['MUSIC_U=test'], ' 晴天 ')).toEqual([track])
    expect(eapi).toHaveBeenCalledWith(
      '/api/cloudsearch/pc',
      { s: '晴天', type: 1, limit: 30, offset: 0, total: true },
      ['MUSIC_U=test'],
    )
  })
  it.each(['186016', 'netease:186016', 'netease:track:186016'])(
    'matches the requested ID %s exactly',
    async (query) => {
      weapi.mockResolvedValueOnce({ body: { code: 200, songs: [{ ...song, id: 111 }, song] }, cookies: [] })
      expect(await search(null, query)).toEqual([track])
      expect(weapi).toHaveBeenCalledWith('/weapi/v3/song/detail', { c: JSON.stringify([{ id: 186016 }]) }, [])
      expect(eapi).not.toHaveBeenCalled()
    },
  )
  it('retains cover, track number and disc metadata on the recording itself', async () => {
    const cover = 'https://p1.music.126.net/cover.jpg'
    const recording = { ...song, al: { ...song.al, id: 10, picUrl: cover }, cd: 'Disc 2', no: 7 }
    eapi.mockResolvedValueOnce({ body: { code: 200, result: { songs: [recording] } }, cookies: [] })
    expect(await search(null, '晴天')).toMatchObject([
      {
        ...track,
        coverUrl: cover,
        release: { title: '叶惠美', coverUrl: cover, discNumber: 2, trackNumber: 7 },
      },
    ])
  })
  it('[spec: music/search-retrievable] offers each recording at the qualities the account may play', async () => {
    const files = { h: {}, sq: {}, hr: {} }
    const songs = [
      { ...song, id: 1, ...files, privilege: { pl: 999000, plLevel: 'jymaster' } },
      { ...song, id: 2, ...files, privilege: { pl: 999000, plLevel: 'lossless' } },
      { ...song, id: 3, h: {}, sq: null, hr: null, privilege: { pl: 999000, plLevel: 'sky' } },
      { ...song, id: 4, ...files, privilege: { pl: 320000, plLevel: 'exhigh' } },
      { ...song, id: 5, ...files, privilege: { pl: 128000, plLevel: 'standard' } },
      { ...song, id: 6, ...files, privilege: { pl: 0, plLevel: 'none' } },
      { ...song, id: 7, ...files },
    ]
    eapi.mockResolvedValueOnce({ body: { code: 200, result: { songs } }, cookies: [] })
    expect((await search(null, '晴天')).map(({ id, qualities }) => [id, qualities])).toEqual([
      ['1', ['standard', 'exhigh', 'lossless', 'hires']],
      ['2', ['standard', 'exhigh', 'lossless']],
      ['3', ['standard', 'exhigh']],
      ['4', ['standard', 'exhigh']],
      ['5', ['standard']],
      ['6', []],
      ['7', undefined],
    ])
  })
  it("[spec: music/search-retrievable] reads an identified track's qualities from its listed privilege", async () => {
    weapi.mockResolvedValueOnce({
      body: { code: 200, songs: [{ ...song, h: {} }], privileges: [{ id: 186016, pl: 320000, plLevel: 'exhigh' }] },
      cookies: [],
    })
    expect(await search(null, '186016')).toEqual([{ ...track, qualities: ['standard', 'exhigh'] }])
  })
  it('does not treat a provider failure as an empty list', async () => {
    eapi.mockResolvedValueOnce({ body: { code: 429 }, cookies: [] })
    await expect(search(null, '晴天')).rejects.toThrow('Netease track search failed')
  })
  it('rejects invalid requests before calling the provider', async () => {
    expect(await search(null, ' ')).toEqual([])
    await expect(search(null, 'a'.repeat(301))).rejects.toThrow('too long')
    await expect(search(null, 'netease:track:9999999999999999')).rejects.toThrow('id is invalid')
    expect(eapi).not.toHaveBeenCalled()
    expect(weapi).not.toHaveBeenCalled()
  })
})
