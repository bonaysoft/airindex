import { createHash } from 'node:crypto'
import { expect, test } from 'vitest'
import { publicSites } from '../public'
import type { Context, Options } from '../types'

const hash = 'a'.repeat(40)
const magnet = `magnet:?xt=urn:btih:${hash}`
type Step = [string, unknown, ((options: Options) => void)?]

async function run(id: string, steps: Step[], q = 'Orbit', cat: number[] = []) {
  const site = publicSites.find((s) => s.id === id)!
  const ctx: Context = {
    base: site.base,
    q,
    cat,
    credentials: { rssKey: 'test key', cookie: 'session=test' },
    async request(path, options = {}) {
      const [expected, value, verify] = steps.shift() ?? []
      expect(new URL(path, site.base).href).toBe(new URL(expected!, site.base).href)
      verify?.(options)
      const text = typeof value === 'string' ? value : JSON.stringify(value)
      return { text, bytes: new TextEncoder().encode(text), url: path, status: 200, headers: new Headers() }
    },
  }
  const hits = await site.search(ctx)
  expect(hits).toHaveLength(1)
  const hit = hits[0]
  expect(hit.title).toContain('Orbit')
  const link = site.resolve
    ? await site.resolve(ctx, new URL(hit.download!, site.base).href)
    : hit.magnet || hit.download
  expect(link).toBeTruthy()
  expect(steps).toHaveLength(0)
  return { ...hit, link }
}

test('[spec: native/search] SubsPlease selects the requested resolution and magnet size', async () => {
  const r = await run(
    'subsplease',
    [
      [
        'api/?tz=UTC&f=search&s=Orbit',
        {
          one: {
            show: 'Orbit',
            page: 'orbit',
            episode: '01',
            downloads: [
              { res: 720, magnet },
              { res: 1080, magnet: `${magnet}&xl=123456` },
            ],
          },
        },
      ],
    ],
    'Orbit 1080p',
  )
  expect(r).toMatchObject({ title: '[SubsPlease] Orbit - 01 (1080p)', size: 123456, category: [5070] })
})
const anime = {
  release: { name: { english: 'Orbit' }, alias: 'orbit', type: { value: 'TV' } },
  hash,
  label: '1080p',
  size: 42,
}
test('[spec: native/search] Anilibria resolves a named release and a latest torrent', async () => {
  const named = await run('anilibria', [
    ['api/v1/app/search/releases?query=Orbit', [{ id: 3 }, { id: 3 }]],
    ['api/v1/anime/torrents/release/3', [anime]],
  ])
  const latest = await run(
    'anilibria',
    [
      ['api/v1/anime/torrents/rss?limit=10', '<rss><channel><item><torrentId>9</torrentId></item></channel></rss>'],
      ['api/v1/anime/torrents/9', anime],
    ],
    '',
  )
  expect(named.link).toBe(`api/v1/anime/torrents/${hash}/file`)
  expect(latest).toEqual(named)
})
test('[spec: native/search] Torrents.csv converts UNIX timestamps and info hashes', async () => {
  const r = await run('torrentscsv', [
    [
      'service/search?size=100&q=Orbit',
      { torrents: [{ name: 'Orbit', infohash: hash, created_unix: 123, size_bytes: 45, completed: 1 }] },
    ],
  ])
  expect(r).toMatchObject({ link: `${magnet}&dn=Orbit`, published: '1970-01-01T00:02:03.000Z', size: 45, grabs: 1 })
})
test('[spec: native/search] Knaben maps categories in both directions and uses the magnet', async () => {
  const r = await run(
    'knaben',
    [
      [
        'https://api.knaben.org/v1',
        { hits: [{ title: 'Orbit', categoryId: [3001000], magnetUrl: magnet, bytes: 420, peers: 3 }] },
        (o) => {
          expect(o.headers?.['Content-Type']).toBe('application/json')
          expect(JSON.parse(o.body!)).toMatchObject({ query: 'Orbit', categories: [3001000] })
        },
      ],
    ],
    'Orbit',
    [2040],
  )
  expect(r).toMatchObject({ link: magnet, category: [2040], size: 420, leechers: 3 })
})
test('[spec: native/search] Erai-Raws filters an authenticated RSS feed and reads namespaced metadata', async () => {
  const r = await run('erai-raws', [
    [
      'feed/?type=magnet&token=test%20key',
      `<rss xmlns:erai="https://www.erai-raws.info/rss-page/"><channel><item><title>Elsewhere</title></item><item><title>Orbit</title><erai:resolution>720p</erai:resolution><erai:size>1.5 GiB</erai:size><erai:infohash>${hash}</erai:infohash></item></channel></rss>`,
    ],
  ])
  expect(r).toMatchObject({ title: 'Orbit 720p', size: 1610612736, link: `${magnet}&dn=Orbit%20720p` })
})
test('[spec: native/search] UniOtaku parses embedded HTML and resolves the detail page with a session', async () => {
  const r = await run('uniotaku', [
    [
      'torrents_.php?categoria=0&grupo=0&status=0&ordenar=0&start=0&length=100&search%5Bvalue%5D=Orbit&search%5Bregex%5D=false',
      {
        data: [
          [
            '<a href="torrents-details.php?id=1">Orbit</a><img src="images/free.gif">',
            '<img alt="Mangá">',
            '',
            4,
            5,
            6,
            '12 MB',
            '<a href="teams-view.php?id=1">Team</a>',
          ],
        ],
      },
    ],
    ['torrents-details.php?id=1', '<a href="download.php?id=1">Get</a>'],
  ])
  expect(r).toMatchObject({
    link: 'download.php?id=1',
    category: [7030],
    title: 'Orbit [Team]',
    seeders: 4,
    downloadVolumeFactor: 0,
  })
})
test('[spec: native/search] Anidex reads file, category and swarm columns', async () => {
  const r = await run('anidex', [
    [
      '?page=search&s=upload_timestamp&o=desc&group_id=0&q=Orbit',
      '<div id="content"><table><tbody><tr><td><a href="?id=8">Manga</a></td><td></td><td><a href="/torrent/9"><span title="Orbit">O...</span></a></td><td><a href="/dl/9"></a></td><td></td><td></td><td>3 MiB</td><td title="2026-11-01"></td><td>3</td><td>2</td><td>90</td></tr></tbody></table></div>',
    ],
  ])
  expect(r).toMatchObject({ link: '/dl/9', category: [7030], size: 3145728, seeders: 3, leechers: 2, grabs: 90 })
})
test('[spec: native/search] AudioBook Bay resolves the book info hash on demand', async () => {
  const r = await run('audiobookbay', [
    [
      '?s=Orbit&tt=1',
      `<div class="post re-ab">${Buffer.from('<div class="postTitle"><h2><a href="/book/1">Orbit</a></h2></div><div class="postContent">File Size: 42 MB</div>').toString('base64')}</div>`,
    ],
    [
      '/book/1',
      `<div class="postTitle"><h1>Orbit</h1></div><table><tr><td>Info Hash:</td><td>${hash}</td></tr></table>`,
    ],
  ])
  expect(r).toMatchObject({ link: `${magnet}&dn=Orbit`, category: [3030], size: 44040192 })
})
test('[spec: native/search] EpubLibre uses the AJAX catalogue and resolves the book magnet', async () => {
  const r = await run('epublibre', [
    [
      'catalogo/index/0/nuevo/todos/sin/todos/Orbit/ajax',
      { contenido: '<div class="span2"><a href="/libro/9"><h2>Writer</h2><h1>Orbit</h1></a></div>' },
      (o) => expect(o.headers?.['X-Requested-With']).toBe('XMLHttpRequest'),
    ],
    ['/libro/9', `<a id="en_desc" href="${magnet}"></a>`],
  ])
  expect(r).toMatchObject({ title: 'Writer - Orbit', category: [7020], link: magnet })
})
test('[spec: native/search] HDRTorrent finds the download variant on the media card page', async () => {
  const r = await run('hdrtorrent', [
    ['index.php?busca=Orbit', '<div class="col"><a class="media-card-link" href="/film">Orbit</a></div>'],
    ['/film', `<div class="infos"><p>Tamanho: 2 GB</p></div><div>1080p <a href="${magnet}">DOWNLOAD TORRENT</a></div>`],
  ])
  expect(r).toMatchObject({ size: 2147483648, link: magnet, category: [2040] })
})
test('[spec: native/search] 1TamilMV builds forum slugs and pairs attachments with magnets', async () => {
  const r = await run('tamilmv', [
    [
      'search/api/search.php?q=Orbit&page=1&per_page=100&sort=newest',
      { results: [{ tid: 1098, title: 'Orbit (DD+5.1)', starter_role: 'admin' }] },
    ],
    [
      'index.php?/forums/topic/1098-orbit-dd51/',
      `<a data-fileext="torrent" href="/attachment.php?id=1">Orbit S01E02 1080p 1GB.torrent</a><a href="${magnet}">Magnet</a>`,
    ],
  ])
  expect(r).toMatchObject({ category: [5040], link: magnet, download: '/attachment.php?id=1' })
})
test('[spec: native/search] LostFilm selects a specific episode and follows tracker metadata', async () => {
  const r = await run(
    'lostfilm',
    [
      [
        'ajaxik.php',
        { data: { series: [{ link: '/series/Orbit' }] } },
        (o) => expect(o.body).toBe('act=common&type=search&val=Orbit'),
      ],
      ['/series/Orbit/season_1', `<div class="external-btn" onclick="PlayEpisode('321001002')"></div>`],
      ['v_search.php?c=321&s=1&e=2', '<meta http-equiv="refresh" content="0; url=/tracker">'],
      [
        '/tracker',
        '<div class="inner-box--subtitle">Orbit, 2026</div><div class="inner-box--item"><div class="inner-box--desc">Видео: 1080p. Размер: 2 ГБ. Перевод</div><div class="inner-box--link"><a href="/file.torrent">Get</a></div></div>',
      ],
    ],
    'Orbit S01E02',
  )
  expect(r).toMatchObject({ title: 'Orbit S01E02 1080p RUS (LostFilm)', size: 2147483648, link: '/file.torrent' })
})
test('[spec: native/search] DivxTotal retrieves the download endpoint for a movie', async () => {
  const r = await run('divxtotal', [
    [
      'page/1/?s=Orbit',
      '<table class="table"><tbody><tr><td><a href="/peliculas-hd/orbit">Orbit</a></td><td></td><td>15-12-2026</td><td>2 GB</td></tr></tbody></table>',
    ],
    ['/peliculas-hd/orbit', '<a href="/download_tt.php?id=44">Download</a>'],
  ])
  expect(r).toMatchObject({ category: [2040], published: '2026-12-15', link: '/download_tt.php?id=44' })
})
test('[spec: native/search] MejorTorrent separates season episodes and returns the right file', async () => {
  const r = await run('mejortorrent', [
    [
      'busqueda/page/1?q=Orbit',
      '<div class="w-11/12"><div class="flex-row"><a href="/serie/orbit">Orbit</a></div></div>',
    ],
    [
      '/serie/orbit',
      '<table><tr class="border"><td></td><td>1x02</td><td>15-12-2026</td><td><a href="/ep.torrent"></a></td></tr></table>',
    ],
  ])
  expect(r).toMatchObject({ category: [5000], title: 'Orbit S01E02', link: '/ep.torrent' })
})
test('[spec: native/search] DonTorrent only requests a protected URL during delivery', async () => {
  const r = await run('dontorrent', [
    [
      'buscar',
      '<div id="buscador"><ul><li><span><a href="/pelicula/orbit">Orbit</a></span></li></ul></div>',
      (o) => expect(o.body).toBe('valor=Orbit&Buscar=Buscar&p=1'),
    ],
    [
      '/pelicula/orbit',
      '<div class="descargar"><div class="card-body"><a class="protected-download" data-content-id="33" data-tabla="peliculas">Download</a></div></div>',
    ],
    [
      'api_validate_pow.php',
      { success: true, challenge: 'abc' },
      (o) => expect(JSON.parse(o.body!)).toEqual({ action: 'generate', content_id: '33', tabla: 'peliculas' }),
    ],
    [
      'api_validate_pow.php',
      { success: true, download_url: '/file.torrent' },
      (o) => {
        const data = JSON.parse(o.body!)
        expect(data.action).toBe('validate')
        expect(
          createHash('sha256')
            .update(data.challenge + data.nonce)
            .digest('hex'),
        ).toMatch(/^000/)
      },
    ],
  ])
  expect(r).toMatchObject({ category: [2000], link: '/file.torrent' })
})

test('[spec: native/search] DivxTotal returns only the episode or pack requested', async () => {
  const result = await run(
    'divxtotal',
    [
      [
        'page/1/?s=Orbit',
        '<table class="table"><tbody><tr><td><a href="/series/orbit">Orbit</a></td></tr></tbody></table>',
      ],
      [
        '/series/orbit',
        '<table class="rwd-table"><tbody><tr><td><a href="/download_tt.php?id=1">Orbit 1x01</a></td></tr><tr><td><a href="/download_tt.php?id=2">Orbit 1x02 al 1x05</a></td></tr></tbody></table>',
      ],
    ],
    'Orbit S01E03',
  )
  expect(result).toMatchObject({ title: 'Orbit S01E02-E05', link: 'https://divxtotal.foo/download_tt.php?id=2' })
})
test('[spec: native/search] Erai-Raws rejects an expired RSS key without echoing it', async () => {
  await expect(
    run('erai-raws', [['feed/?type=magnet&token=test%20key', '<error><status>403</status></error>']]),
  ).rejects.toThrow('Invalid Erai-Raws feed. Check the RSS key.')
})
test('[spec: native/search] Anilibria keeps other releases when one details response fails', async () => {
  const result = await run('anilibria', [
    ['api/v1/app/search/releases?query=Orbit', [{ id: 1 }, { id: 2 }]],
    ['api/v1/anime/torrents/release/1', 'temporarily unavailable'],
    ['api/v1/anime/torrents/release/2', [anime]],
  ])
  expect(result.title).toBe('Orbit 1080p')
})
