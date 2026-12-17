import { load } from 'cheerio/slim'
import type { Adapter } from '../types'
import { bytes, expand, html, magnet, required } from './common'

type SubsRelease = {
  page: string
  show: string
  episode: string
  release_date: string
  downloads: { res: string; magnet: string }[]
}
const subsPlease: Adapter = {
  id: 'subsplease',
  name: 'SubsPlease',
  base: 'https://subsplease.org/',
  access: 'public',
  fields: [],
  categories: [5070, 2020],
  async search({ q, request }) {
    const term = q.replace(/\[?SubsPlease\]?|\(?\b(?:480|720|1080)p\)?/gi, '').trim()
    const result = await request(`api/?tz=UTC&${term ? `f=search&s=${encodeURIComponent(term)}` : 'f=latest'}`)
    const releases: Record<string, SubsRelease> = JSON.parse(result.text)
    const resolution = q.match(/\b(480|720|1080)p/i)?.[1]
    return Object.values(releases).flatMap((r) =>
      r.downloads
        .filter((d) => !resolution || String(d.res) === resolution)
        .map((d) => ({
          title: `[SubsPlease] ${r.show} - ${r.episode} (${d.res}p)`,
          details: `shows/${r.page}/`,
          magnet: d.magnet,
          category: String(r.episode).toLowerCase() === 'movie' ? [5070, 2020] : [5070],
          published: r.release_date,
          size: Number(new URL(d.magnet).searchParams.get('xl')) || undefined,
        })),
    )
  },
}

type AnimeTorrent = {
  hash: string
  label: string
  size: number
  seeders: number
  leechers: number
  completed_times: number
  updated_at: string
  release: { alias: string; name: { english: string; main: string }; type: { value: string } }
}
const anilibria: Adapter = {
  id: 'anilibria',
  name: 'Anilibria',
  base: 'https://aniliberty.top/',
  access: 'public',
  fields: [],
  categories: [5000, 5070],
  async search({ q, request }) {
    const root = 'api/v1/anime/torrents/'
    const page = await request(q ? `api/v1/app/search/releases?query=${encodeURIComponent(q)}` : `${root}rss?limit=10`)
    const $ = load(q ? '' : page.text, { xml: true })
    const ids: string[] = q
      ? JSON.parse(page.text).map((r: { id: number }) => String(r.id))
      : $('torrentId')
          .toArray()
          .map((el) => $(el).text())
    return expand(
      [...new Set(ids)].filter((id) => /^\d+$/.test(id)),
      async (id) => {
        const data: AnimeTorrent | AnimeTorrent[] = JSON.parse((await request(root + (q ? 'release/' : '') + id)).text)
        return [data].flat().map((t) => ({
          title: [t.release.name.english || t.release.name.main, t.label].join(' ').trim(),
          details: `anime/releases/release/${t.release.alias}`,
          download: `${root + t.hash}/file`,
          category: [t.release.type?.value === 'DORAMA' ? 5000 : 5070],
          size: t.size,
          seeders: t.seeders,
          leechers: t.leechers,
          grabs: t.completed_times,
          published: t.updated_at,
        }))
      },
    )
  },
}

type CsvTorrent = {
  name: string
  infohash: string
  created_unix: number
  size_bytes: number
  seeders: number
  leechers: number
  completed: number
}
const torrentsCsv: Adapter = {
  id: 'torrentscsv',
  name: 'Torrents.csv',
  base: 'https://torrents-csv.com/',
  access: 'public',
  fields: [],
  categories: [8000],
  probe: 'linux',
  async search({ request, q }) {
    if (q.trim().length < 3) return []
    const data: { torrents: CsvTorrent[] } = JSON.parse(
      (await request(`service/search?size=100&q=${encodeURIComponent(q)}`)).text,
    )
    return data.torrents.map((r) => ({
      title: r.name,
      details: `search?q=${encodeURIComponent(r.name)}`,
      magnet: magnet(r.infohash, r.name),
      category: [8000],
      published: new Date(r.created_unix * 1000).toISOString(),
      size: r.size_bytes,
      seeders: r.seeders,
      leechers: r.leechers,
      grabs: r.completed,
    }))
  },
}

const knabenGroups = [
  [3000, 3010, 3040, 3030, 3020, 3050, 3050],
  [5000, 5040, 5030, 5045, 5080, 5020, 5060, 5050, 5050],
  [2000, 2040, 2030, 2045, 2070, 2010, 2010, 2060, 2020],
  [4000, 4050, 4010, 4030, 4020],
  [6000, 6040, 6060, 6070, 6070, 6070],
  [5070, 5070, 5070, 5070, 5070, 3020, 7050, 3050, 5070],
  [1000, 1180, 1080, 1080, 1080, 1120, 1020, 1050, 1040, 1010, 1010, 1030, 1130, 1110, 1030, 1090],
  [4040, 4070, 4060, 4040],
  [7000, 7020, 7030, 7010, 7040, 7050],
  [8000, 8010],
]
const knabenCategories = new Map(
  knabenGroups.flatMap((group, i) => group.map((cat, j) => [(i + 1) * 1000000 + j * 1000, cat] as const)),
)
type KnabenHit = {
  title: string
  details: string
  categoryId: number[]
  magnetUrl?: string
  hash?: string
  bytes: number
  seeders: number
  peers: number
  date: string
}
const knaben: Adapter = {
  id: 'knaben',
  name: 'Knaben',
  base: 'https://knaben.org/',
  hosts: ['api.knaben.org'],
  access: 'public',
  fields: [],
  categories: [...new Set(knabenCategories.values())],
  async search({ q, cat, request }) {
    const categories = [...knabenCategories]
      .filter(([, v]) => cat.includes(v) || cat.includes(Math.floor(v / 1000) * 1000))
      .map(([k]) => k)
    const body = JSON.stringify({
      order_by: 'date',
      order_direction: 'desc',
      from: 0,
      size: 100,
      hide_unsafe: true,
      ...(q ? { search_type: '100%', search_field: 'title', query: q } : {}),
      ...(categories.length ? { categories } : {}),
    })
    const page = await request('https://api.knaben.org/v1', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body,
    })
    const data: { hits: KnabenHit[] } = JSON.parse(page.text)
    return data.hits.flatMap((r) => {
      const link = r.magnetUrl || (r.hash && magnet(r.hash, r.title))
      if (!link) return []
      return [
        {
          title: r.title,
          details: r.details,
          magnet: link,
          category: [...new Set((r.categoryId ?? []).map((id) => knabenCategories.get(id) ?? 8000))],
          size: r.bytes,
          seeders: r.seeders,
          leechers: r.peers,
          published: r.date,
        },
      ]
    })
  },
}

const eraiRaws: Adapter = {
  id: 'erai-raws',
  name: 'Erai-Raws',
  base: 'https://www.erai-raws.info/',
  access: 'semi-private',
  fields: ['rssKey'],
  categories: [5070],
  async search({ q, request, credentials }) {
    const page = await request(`feed/?type=magnet&token=${encodeURIComponent(credentials.rssKey)}`)
    const $ = load(page.text, { xml: true })
    if (!$('channel').length) throw new Error('Invalid Erai-Raws feed. Check the RSS key.')
    return $('item')
      .toArray()
      .flatMap((el) => {
        const field = (name: string) => $(el).find(name).text().trim()
        const title = [field('title'), field('erai\\:resolution')].join(' ').trim()
        if (
          !q
            .toLowerCase()
            .split(/\s+/)
            .every((word) => title.toLowerCase().includes(word))
        )
          return []
        const link = field('link')
        return [
          {
            title,
            category: [5070],
            published: field('pubDate'),
            size: bytes(field('erai\\:size')),
            details: load(field('description'))('a').first().attr('href'),
            magnet: link.startsWith('magnet:') ? link : magnet(field('erai\\:infohash'), title),
          },
        ]
      })
  },
}

const uniOtaku: Adapter = {
  id: 'uniotaku',
  name: 'UniOtaku',
  base: 'https://tracker.uniotaku.com/',
  access: 'semi-private',
  fields: ['cookie'],
  categories: [5070, 2020, 7030, 5050, 3000, 6000, 6070],
  async search({ q, request }) {
    const query = new URLSearchParams({
      categoria: '0',
      grupo: '0',
      status: '0',
      ordenar: '0',
      start: '0',
      length: '100',
      'search[value]': q,
      'search[regex]': 'false',
    })
    const page = await request(`torrents_.php?${query}`)
    const data: { data: string[][] } = JSON.parse(page.text)
    return data.data.map((row) => {
      const $ = load(row[0])
      const a = $('a[href^="torrents-details.php?id="]').first()
      const details = required(a.attr('href'))
      const group = load(row[7])('a[href*="teams-view.php?id="]').text().trim()
      const key =
        load(row[1])('img[alt]')
          .attr('alt')
          ?.replace(/ Completo$/, '') || 'Anime'
      const mapping: Record<string, number> = {
        Filme: 2020,
        Mangá: 7030,
        Dorama: 5050,
        OST: 3000,
        Hentai: 6000,
        'H Doujinshi': 6070,
        Tokusatsu: 5050,
        'Live Action': 5050,
      }
      return {
        title: a.text().trim() + (group ? ` [${group}]` : ''),
        download: details,
        details,
        category: [mapping[key] ?? 5070],
        seeders: Number(row[3]),
        leechers: Number(row[4]),
        grabs: Number(row[5]),
        size: bytes(row[6]),
        downloadVolumeFactor: $('img[src*="images/free.gif"]').length
          ? 0
          : $('img[src*="images/silverdownload.gif"]').length
            ? 0.5
            : 1,
      }
    })
  },
  async resolve(ctx, url) {
    const $ = await html(ctx, url)
    return required($('a[href^="download.php?id="]').attr('href'))
  },
}
export const apiSites = [subsPlease, anilibria, torrentsCsv, knaben, eraiRaws, uniOtaku]
