import { expect, test } from 'vitest'
import { families } from '../families'
import type { Context, Options } from '../types'

const data = new TextEncoder().encode('d4:infod4:name4:testee')
function fixture(id: string, cat: number, body: unknown) {
  const adapter = families.find((a) => a.id === id)!
  const calls: { url: URL; options: Options }[] = []
  const ctx: Context = {
    base: adapter.base,
    q: 'Sun & Sea',
    cat: [cat],
    credentials: Object.fromEntries(adapter.fields.map((key) => [key, `${key}-test`])),
    async request(path, options = {}) {
      const url = new URL(path, adapter.base)
      calls.push({ url, options })
      const response = options.method === 'POST' ? { token: 'session-key' } : body
      const text = JSON.stringify(response)
      return {
        status: 200,
        headers: new Headers(),
        url: url.href,
        text,
        bytes: options.download ? data : new TextEncoder().encode(text),
      }
    },
  }
  return { ctx, calls, adapter }
}

const sites = [
  ['alpharatio', 'TvHD', 5040, '2', undefined],
  ['brokenstones', 'MacOS Games', 4030, '2', undefined],
  ['crumbs', 'Music', 3000, '1', 'token apikey-test'],
  ['dicmusic', 'Applications', 4000, '2', undefined],
  ['desigaane', 'Music', 3000, '1', 'apikey-test'],
  ['greatposterwall', 'Movies 电影', 2000, '1', undefined],
  ['orpheus', 'Comics', 7030, '7', 'token apikey-test'],
  ['redacted', 'Audiobooks', 3030, '4', 'apikey-test'],
  ['secretcinema', 'Movies', 2000, '1', undefined],
  ['simurg', 'Magazines', 7010, '8', 'token apikey-test'],
] as const

test.each(sites)(
  '[spec: native/search] %s searches and downloads through Gazelle',
  async (id, label, code, key, authorization) => {
    const torrent = {
      torrentId: 41,
      category: label,
      time: '2024-05-06 09:10:11',
      size: '10000',
      seeders: 4,
      leechers: 1,
      snatches: 20,
      isFreeleech: id !== 'greatposterwall',
      freeType: '12',
      format: id === 'simurg' ? 'PDF' : undefined,
    }
    const group = { groupName: 'Sun &amp; Sea', groupYear: 2024 }
    const result =
      id === 'alpharatio' ? { ...group, ...torrent } : { ...group, torrents: [torrent, { ...torrent, torrentId: 42 }] }
    const { ctx, calls, adapter } = fixture(id, code, { status: 'success', response: { results: [result] } })
    expect(adapter.fields).toEqual(authorization ? ['apikey'] : ['cookie'])
    const hits = await adapter.search(ctx)
    expect(hits).toHaveLength(id === 'alpharatio' ? 1 : 2)
    const { url, options } = calls[0]
    expect(url.pathname).toBe('/ajax.php')
    expect(url.searchParams.get('action')).toBe('browse')
    expect(url.searchParams.get('searchstr')).toBe(ctx.q)
    expect(url.searchParams.get(`filter_cat[${key}]`)).toBe('1')
    expect(options.headers?.Authorization).toBe(authorization)
    expect(hits[0]).toMatchObject({
      title: expect.stringContaining('Sun & Sea [2024]'),
      category: [code],
      size: 10000,
      seeders: 4,
      leechers: 1,
      grabs: 20,
      published: id === 'greatposterwall' ? '2024-05-06T01:10:11.000Z' : '2024-05-06T09:10:11.000Z',
      downloadVolumeFactor: id === 'greatposterwall' ? 0.5 : 0,
      details: '/torrents.php?torrentid=41',
    })
    expect(await adapter.resolve!(ctx, new URL(hits[0].download!, ctx.base).href)).toEqual(data)
    expect(calls[1].url.search).toBe('?action=download&id=41')
    expect(calls[1].options.headers?.Authorization).toBe(authorization)
  },
)

test('[spec: native/search] GazelleGames uses keyed groups and platform filters', async () => {
  const { adapter, ctx, calls } = fixture('gazellegamesapi', 4050, {
    status: 'success',
    response: {
      22: {
        Artists: [{ name: 'Windows' }],
        Torrents: {
          41: {
            ID: 41,
            ReleaseTitle: 'Sun &amp; Sea',
            Size: '5400',
            Time: '2026-10-19 08:12:14',
            Seeders: 5,
            Leechers: 0,
            Snatched: 14,
            FreeTorrent: '2',
          },
        },
      },
    },
  })
  const [hit] = await adapter.search(ctx)
  expect(calls[0].url.pathname).toBe('/api.php')
  expect(calls[0].url.searchParams.get('request')).toBe('search')
  expect([...calls[0].url.searchParams.values()]).toContain('Windows')
  expect(calls[0].options.headers?.['X-API-Key']).toBe('apikey-test')
  expect(hit).toMatchObject({
    title: 'Sun & Sea',
    category: [4050],
    details: '/torrents.php?torrentid=41&id=22',
    size: 5400,
    uploadVolumeFactor: 0,
    downloadVolumeFactor: 0,
  })
  const url = new URL(hit.download!, ctx.base)
  expect(url.searchParams.get('torrent_pass')).toBe('passkey-test')
  expect(url.searchParams.get('authkey')).toBe('authkey-test')
  expect(await adapter.resolve!(ctx, url.href)).toEqual(data)
  expect(calls[1].options.headers?.['X-API-Key']).toBe('apikey-test')
})

test.each([
  ['avistaz', 3000, 'type', '3', { type: 'Music' }],
  ['animez', 5070, 'format[]', 'OVA', { format: 'OVA', release_title: 'Sun & Sea OVA' }],
  ['cinemaz', 2040, 'type', '1', { type: 'Movie', video_quality: '1080p' }],
  ['exoticaz', 6010, 'category', '5', { category: { 5: 'DVD' } }],
  ['privatehd', 5045, 'type', '2', { type: 'TV-Show', video_quality: '2160p' }],
] as const)('[spec: native/search] %s uses native AvistaZ API', async (id, code, field, key, extra) => {
  const download = `https://${id}.to/download/314?pid=test`
  const { adapter, ctx, calls } = fixture(id, code, {
    data: [
      {
        ...extra,
        url: `https://${id}.to/torrent/314`,
        download,
        file_name: 'Sun & Sea',
        file_size: 55000,
        seed: 3,
        leech: 2,
        completed: 5,
        download_multiply: 0.5,
        upload_multiply: 2,
        created_at_iso: '2026-05-01T00:00:00Z',
      },
    ],
  })
  const [hit] = await adapter.search(ctx)
  expect(calls[0].url.pathname).toBe('/api/v1/jackett/auth')
  expect(Object.fromEntries(new URLSearchParams(calls[0].options.body))).toEqual({
    username: 'username-test',
    password: 'password-test',
    pid: 'pid-test',
  })
  expect(calls[1].url.pathname).toBe('/api/v1/jackett/torrents')
  expect(calls[1].url.searchParams.getAll(field)).toContain(key)
  expect(calls[1].url.searchParams.get('search')).toBe(ctx.q)
  if (id === 'privatehd') expect(calls[1].url.searchParams.get('video_quality[]')).toBe('6')
  expect(calls[1].options.headers?.Authorization).toBe('Bearer session-key')
  expect(hit).toMatchObject({
    category: [code],
    title: id === 'animez' ? 'Sun & Sea OVA' : 'Sun & Sea',
    download,
    size: 55000,
    seeders: 3,
    leechers: 2,
    grabs: 5,
    downloadVolumeFactor: 0.5,
    uploadVolumeFactor: 2,
  })
  if (id === 'animez') {
    expect(await adapter.resolve!(ctx, download)).toEqual(data)
    expect(calls[3].options.headers?.Authorization).toBe('Bearer session-key')
  }
})

test.each([
  ['speedapp', 2040, 8],
  ['retroflix', 5000, 402],
] as const)('[spec: native/search] %s renews its bearer for download', async (id, code, key) => {
  const { ctx, adapter, calls } = fixture(id, code, [
    {
      id: 44,
      name: '[REQUESTED]Sun & Sea',
      category: { id: key },
      url: '/torrent/44',
      size: 5000,
      created_at: '2024-01-02T21:00:00+02:00',
      times_completed: 4,
      seeders: 30,
      leechers: 5,
      download_volume_factor: 0,
      upload_volume_factor: 1,
    },
  ])
  const [hit] = await adapter.search(ctx)
  expect(calls[0].url.pathname).toBe('/api/login')
  expect(JSON.parse(calls[0].options.body!)).toEqual({ username: 'email-test', password: 'password-test' })
  expect(calls[1].url.pathname).toBe('/api/torrent')
  expect(calls[1].url.searchParams.getAll('categories[]')).toContain(String(key))
  expect(calls[1].options.headers?.Authorization).toBe('Bearer session-key')
  expect(hit).toMatchObject({
    category: [code],
    title: 'Sun & Sea',
    download: '/api/torrent/44/download',
    grabs: 4,
    published: '2024-01-02T19:00:00.000Z',
  })
  expect(await adapter.resolve!(ctx, new URL(hit.download!, ctx.base).href)).toEqual(data)
  expect(calls[2].url.pathname).toBe('/api/login')
  expect(calls[3].options.headers?.Authorization).toBe('Bearer session-key')
})

test('[spec: native/search] API credential errors do not echo server messages or look like empty searches', async () => {
  const { ctx, adapter } = fixture('redacted', 3000, { status: 'failure', error: 'apikey-test' })
  await expect(adapter.search(ctx)).rejects.toThrow('Tracker rejected the search')
  const empty = fixture('redacted', 3000, { status: 'success', response: { results: [] } })
  expect(await empty.adapter.search(empty.ctx)).toEqual([])
})

test('[spec: native/search] movie quality filters use media metadata and retain release filenames', async () => {
  const { ctx, adapter, calls } = fixture('greatposterwall', 2045, {
    response: {
      results: [
        {
          groupName: 'Sun & Sea',
          torrents: [
            {
              torrentId: 91,
              fileName: 'Sun.and.Sea.2026.UHD.mkv',
              resolution: '2160p',
              freeType: '2',
            },
          ],
        },
      ],
    },
  })
  const [hit] = await adapter.search(ctx)
  expect(calls[0].url.searchParams.get('filter_cat[1]')).toBe('1')
  expect(hit).toMatchObject({
    category: [2045],
    title: 'Sun.and.Sea.2026.UHD.mkv',
    downloadVolumeFactor: 0,
    uploadVolumeFactor: 0,
  })
})

test('[spec: native/search] invalid bearer credentials stop before search', async () => {
  const { ctx, adapter, calls } = fixture('animez', 5070, {})
  const request = ctx.request
  ctx.request = async (path, options) => ({ ...(await request(path, options)), text: '{"message":"invalid password"}' })
  await expect(adapter.search(ctx)).rejects.toThrow('Tracker authentication failed')
  expect(calls).toHaveLength(1)
})
