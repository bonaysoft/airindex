import { describe, expect, it } from 'vitest'
import { privateSites } from '../private'
import type { Context, Options } from '../types'
import { date } from './common'

function fixture(id: string, pages: string[], q = 'Orbit', cat: number[] = []) {
  const adapter = privateSites.find((site) => site.id === id)!
  const requests: { url: URL; options: Options }[] = []
  const ctx: Context = {
    q,
    cat,
    base: adapter.base,
    credentials: { cookie: 'session=example', token: 'example' },
    async request(path, options = {}) {
      const url = new URL(path, adapter.base)
      expect(url.origin).toBe(new URL(adapter.base).origin)
      const text = pages[requests.length]
      if (text === undefined) throw Error('Unexpected request')
      requests.push({ url, options })
      return { url: url.href, text, headers: new Headers(), status: 200, bytes: new TextEncoder().encode(text) }
    },
  }
  return { adapter, ctx, requests, search: () => adapter.search(ctx) }
}
const gib = 1024 ** 3
const link = '<a href="download.php?id=42">DL</a>'
const details = '<a href="details.php?id=42" title="Orbit">Orbit</a>'
function table(id: string, cells: string[], header = '', cls = '') {
  return `<table id="${id}"><tbody>${header}<tr class="${cls}"><td>${cells.join('</td><td>')}</td></tr></tbody></table>`
}
const sorted = (cat: string) =>
  table('sortabletable', [
    `<a href="browse.php?category=${cat}">Movie</a>`,
    `<div>${details}</div>`,
    link,
    '',
    '1 GiB',
    '30',
    '6',
    '2',
  ])
const stats = ['1 GiB', '30', '6', '2']
const examples: [string, string, number, string][] = [
  ['immortalseed', sorted('16'), 2040, 'selectedcats2=16'],
  ['xspeeds', sorted('162'), 2040, 'search_type=t_name'],
  [
    'bigbbs',
    table('torrents_table_classic', [
      '<a href="?p=torrents&pid=10&cid=41">HD</a>',
      '<a href="?p=torrents&pid=10&action=details&tid=42">Orbit</a><a href="?p=torrents&pid=10&action=download&tid=42">DL</a>',
      '<a rel="torrent_size">1 GiB</a><a rel="torrent_seeders">6</a><a rel="torrent_leechers">2</a>',
    ]),
    2040,
    'keywords=Orbit',
  ],
  [
    'bithdtv',
    table('torrents-index-table-body', [
      link,
      '<a href="torrents.php?cat=7">Movies</a>',
      details,
      '',
      '',
      '2026-01-0117:34:00',
      ...stats,
    ]),
    2000,
    'cat=7',
  ],
  [
    'iptorrents',
    table('torrents', [
      '<a href="?90">HD</a>',
      '<a class="hv" href="/t/42">Orbit</a>',
      '<a href="/download.php/42">DL</a>',
      '',
      '',
      ...stats,
    ]),
    2040,
    'q=%2B%28Orbit%29',
  ],
  [
    'norbits',
    table('torrentTable', [
      '<a href="browse.php?main_cat[]=1">Film</a><a href="?sub2_cat[]=19">HD</a>',
      details + link,
      '',
      '',
      '',
      '',
      ...stats,
    ]),
    2040,
    'sub2_cat%5B%5D=19',
  ],
  [
    'pretome',
    table(
      '',
      ['<a href="browse.php?cat[]=19&tags=1080p">Film</a>', details, link, '', '', '', '', ...stats],
      '',
      'browse',
    ),
    2040,
    'tf=any',
  ],
  [
    'revolutiontt',
    table('torrents-table', [
      '<span class="br_type"><a href="browse.php?cat=12">HD</a></span>',
      '<span class="br_right"><a href="details.php?id=42"><b>Orbit</b></a></span>',
      '',
      link,
      '',
      '',
      ...stats,
    ]),
    2040,
    'c12=1',
  ],
  [
    'torrentbytes',
    table(
      '',
      ['<a href="browse.php?cat=5">Film</a>', link + details, '', '', '', '', ...stats],
      '<tr><td class="colhead">Type</td></tr>',
    ),
    2040,
    'c5=1',
  ],
  [
    'toloka',
    `<table class="forumline"><tbody><tr class="prow1"><td/><td><a href="?f=117">Film</a></td><td>${details}</td><td></td><td></td><td>${link}</td><td>1 ГБ</td><td></td><td></td><td><b>6</b></td><td><b>2</b></td></tr></tbody></table>`,
    2000,
    'f%5B%5D=117',
  ],
  [
    'libble',
    '<table id="torrent_table"><tbody><tr class="group"><td class="cats_col"><div class="cats_music"></div><strong><a href="artist.php?id=1">Star</a><a href="torrents.php?id=10">Orbit</a></strong></td></tr><tr class="group_torrent groupid_10"><td><span><a href="torrents.php?action=download&id=42">DL</a></span><a href="torrents.php?id=10">FLAC</a></td><td>3</td><td>2026-01-01</td><td>1 GiB</td><td>30</td><td>6</td><td>2</td></tr></tbody></table>',
    3000,
    'searchstr=Orbit',
  ],
  [
    'torrentday',
    JSON.stringify([{ name: 'Orbit', t: 42, c: 96, size: gib, seeders: 6, leechers: 2, ctime: 1750000000 }]),
    2045,
    '?96;q=Orbit',
  ],
]
describe('[spec: native/search] private tracker protocols', () => {
  it.each(examples)('%s searches with mapped categories and reads a release', async (id, body, code, query) => {
    const f = fixture(id, [body], 'Orbit', [code])
    const result = await f.search()
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({
      title: expect.stringContaining('Orbit'),
      size: gib,
      seeders: 6,
      leechers: 2,
      category: [code],
      download: expect.stringContaining('42'),
    })
    const { url, options } = f.requests[0]
    expect(options.body || url.search).toContain(query)
    if (id === 'xspeeds') expect(options.method).toBe('POST')
  })
  it('RuTracker uses CP1251 search, byte counts and forum-relative links', async () => {
    const f = fixture(
      'rutracker',
      [
        '<table id="tor-tbl"><tbody><tr><td></td><td class="f-name-col"><a href="viewforum.php?f=22">Кино</a></td><td class="t-title-col"><div class="t-title"><a class="tLink" href="viewtopic.php?t=42">Фильм</a></div></td><td></td><td></td><td class="tor-size" data-ts_text="12345"><a class="tr-dl" href="dl.php?t=42">DL</a></td><td><b>6</b></td><td>2</td><td>30</td><td data-ts_text="1750000000"></td></tr></tbody></table>',
      ],
      'Фильм',
    )
    expect(await f.search()).toMatchObject([
      {
        title: 'Фильм',
        size: 12345,
        download: 'https://rutracker.org/forum/dl.php?t=42',
        seeders: 6,
        category: [2000],
      },
    ])
    expect(f.requests[0].url.search.toLowerCase()).toContain('nm=%d4%e8%eb%fc%ec')
  })
  it('BakaBT follows the peer page to resolve a torrent [spec: native/delivery]', async () => {
    const f = fixture('bakabt', [
      '<table class="torrents"><tr class="torrent_alt"><td class="category"><span title="Anime Series"></span></td><td><a class="title" href="/torrent/1">Orbit</a></td><td class="peers">32 / <a href="/peers/1">6</a><a href="/peers/1">2</a></td><td class="size">1 GiB</td></tr></table>',
      '<a class="download_link" href="/download/1.torrent">DL</a>',
    ])
    const [hit] = await f.search()
    expect(hit).toMatchObject({ title: 'Orbit', category: [5070], download: '/peers/1', seeders: 6, leechers: 2 })
    expect(await f.adapter.resolve!(f.ctx, new URL(hit.download!, f.ctx.base).href)).toBe('/download/1.torrent')
  })
  it('AniDUB expands a series into its releases and ignores other origins', async () => {
    const f = fixture('anidub', [
      '<div id="dle-content"><div class="searchitem"><h3><a href="https://other.invalid/">Skip</a><a href="/anime_tv/orbit">Orbit</a></h3></div></div>',
      '<h1 id="news-title">Orbit</h1><div id="tabs"><div class="torrent_c"><div id="tv720"><div id="torrent_42_info"><ul class="list down"><li class="red">1.5 GB</li><li class="li_distribute_m">6</li></ul></div></div></div></div>',
    ])
    expect(await f.search()).toMatchObject([
      { title: 'Orbit [tv720]', size: 1.5 * gib, category: [5070], download: 'engine/download.php?id=42', seeders: 6 },
    ])
    expect(f.requests[0].options.body).toContain('story=orbit')
  })
  it('Torrent Network obtains passkeys only at download time [spec: native/delivery]', async () => {
    const f = fixture('torrentnetwork', [
      JSON.stringify({ data: [[18, 'Orbit', 42, 1750000000, 0, gib, 6, 2, 0, '', 2, 0]] }),
      JSON.stringify({ passkey: 'test-only' }),
    ])
    const [hit] = await f.search()
    expect(hit).toMatchObject({
      title: 'Orbit',
      category: [2040],
      download: 'sdownload/42',
      downloadVolumeFactor: 0,
      size: gib,
    })
    expect(f.requests).toHaveLength(1)
    expect(f.requests[0].options.headers?.Authorization).toBe('example')
    expect(await f.adapter.resolve!(f.ctx, new URL(hit.download!, f.ctx.base).href)).toBe(
      'https://tntracker.org/sdownload/42/test-only',
    )
    expect(f.requests[1].url.pathname).toBe('/api/curuser')
  })
  it('TV Store encodes a show name and resolves the release filename', async () => {
    const record = Array(27).fill('0')
    Object.assign(record, { 2: '42', 3: '1x03', 6: '2026-01-01 15:00:00', 11: String(gib), 20: '6', 21: '2', 22: '30' })
    const f = fixture('tvstore', [[1, 15, 1, ...record].join('\\'), '1\\\\Orbit.S01E03.1080p.mkv\\\\'], 'Orbit S01E03')
    expect(await f.search()).toMatchObject([
      { title: 'Orbit.S01E03.1080p', category: [5040], size: gib, download: 'torrent/download.php?id=42', grabs: 30 },
    ])
    expect(f.requests[0].url.searchParams.get('c')).toBe('T3JiaXQ=')
    expect(f.requests[0].url.searchParams.get('e')).toBe('03')
    expect(f.requests[1].url.searchParams.get('func')).toBe('getToggle')
  })
  it('reads tracker-specific calendar formats without swapping the month and day', () => {
    expect(date('18-04-2025 13:22')).toBe('2025-04-18T13:22:00.000Z')
    expect(date('2025-04-18 01:22 PM')).toBe('2025-04-18T13:22:00.000Z')
    expect(date('2025-04-1813:22:00')).toBe('2025-04-18T13:22:00.000Z')
  })
  it('recognizes expired sessions instead of silently returning no hits', async () => {
    const f = fixture('pretome', ['<form><input type="password"></form>'])
    await expect(f.search()).rejects.toMatchObject({ status: 409 })
  })
})
