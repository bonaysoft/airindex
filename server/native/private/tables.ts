import { date, encoded, html, latin, num, rows, site, size } from './common'

const details = 'a[href*="details.php?id="]'
const download = 'a[href*="download.php"]'
const first = 'td:first-child a'

function sortable(id: 'immortalseed' | 'xspeeds', name: string, host: string) {
  const post = id === 'xspeeds'
  return site(id, name, host, async ({ request, q }, ids, category) => {
    const params = new URLSearchParams({
      category: post && ids.length === 1 ? ids[0] : '0',
      include_dead_torrents: 'yes',
      sort: 'added',
      order: 'desc',
    })
    if (q || post) {
      params.set('do', 'search')
      params.set('keywords', post ? q : q.replace(/[ ._-]+/g, ' '))
      params.set('search_type', 't_name')
    }
    if (!post && ids.length) params.set('selectedcats2', ids.join(','))
    const $ = html(
      await (post
        ? request('browse.php', { method: 'POST', body: params.toString() })
        : request(`browse.php?${params}`)),
    )
    return rows($, '#sortabletable tr', ({ text, link, find, param, stats }) => {
      const stamp = text('td:nth-child(2) > div:last-child').match(/\d{2,4}-\d\d-\d{2,4} \d\d:\d\d(?: [ap]m)?/i)?.[0]
      const bonus = (prefix: string) => find(`img[alt^="${prefix}"], img[title^="${prefix}"]`).length > 0
      return {
        title: post ? text(details) : text('.tooltip-content > div:first-of-type') || text(details),
        details: link(details),
        download: post ? link('td:nth-child(3) a') : link(download),
        category: category(param(first, 'category')),
        ...stats(5, 6, 7, 8),
        published: date(stamp),
        downloadVolumeFactor:
          bonus('Free Torrent') || bonus('Sitewide Free Torrent') ? 0 : bonus('Silver Torrent') ? 0.5 : 1,
        uploadVolumeFactor: bonus('x2 Torrent') ? 2 : 1,
      }
    })
  })
}
const bigbbs = site('bigbbs', 'BigBBS', 'bigbbs.eu', async ({ q, request }, ids, category) => {
  const params = new URLSearchParams({ p: 'torrents', pid: '32', search_type: 'name' })
  if (q) params.set('keywords', q.trim().replace(/[^a-z0-9]+/gi, '%25'))
  if (ids.length === 1) params.set('[cid]', ids[0])
  const $ = html(await request(`?${params}`))
  const title = 'a[href*="action=details&tid="]'
  return rows($, '#torrents_table_classic tr', ({ find, text, link, param }) => ({
    title: text(title),
    details: link(title),
    download: link('a[href*="action=download&tid="]'),
    category: category(param('a[href*="cid="]', 'cid')),
    size: size(text('[rel=torrent_size]')),
    seeders: num(text('[rel=torrent_seeders]')),
    leechers: num(text('[rel=torrent_leechers]')),
    grabs: num(text('[rel=times_completed]')),
    published: date(text('td.torrent_name').match(/\d\d-\d\d-\d{4} \d\d:\d\d(?::\d\d)?/)?.[0]),
    downloadVolumeFactor: find('img[src$="/torrent_free.png"]').length ? 0 : 1,
  }))
})
const bithdtv = site(
  'bithdtv',
  'BIT-HDTV',
  'www.bit-hdtv.com',
  async ({ q, request }, ids, category) => {
    const $ = html(await request(`torrents.php?options=0&cat=${ids.length === 1 ? ids[0] : '0'}&search=${encoded(q)}`))
    return rows($, '#torrents-index-table-body tr', ({ row, text, find, link, field, param, stats }) => {
      const title = 'td:nth-child(3) a'
      const color = row.attr('bgcolor')?.toUpperCase()
      return {
        title: find(title).attr('title') || text(title),
        details: link(title),
        download: link(download),
        category: category(param('td:nth-child(2) a', 'cat')),
        published: date(field(6)),
        ...stats(7, 8, 9, 10),
        downloadVolumeFactor: color === '#FFFF99' || color === '#CCFF99' ? 0 : 1,
        uploadVolumeFactor: color === '#DDDDDD' || color === '#CCFF99' ? 2 : 1,
      }
    })
  },
  { encoding: latin },
)

const iptorrents = site('iptorrents', 'IPTorrents', 'iptorrents.com', async ({ q, request, base }, ids, category) => {
  const params = new URLSearchParams({ o: 'time' })
  for (const id of ids) params.set(id, '')
  if (q) params.set('q', `+(${q})`)
  const $ = html(await request(`t?${params}`, { headers: { Referer: `${base}t` } }))
  const headers = $('table#torrents thead th')
    .toArray()
    .map((th) => $(th).text().trim().toLowerCase())
  const index = (key: string, fallback: number) => headers.indexOf(`sort by ${key}`) + 1 || fallback
  return rows($, 'table#torrents tr:has(a.hv)', ({ row, text, link, find, stats }) => {
    const last = row.children('td').length
    return {
      title: text('a.hv'),
      details: link('a.hv'),
      download: link('a[href*="download.php/"]'),
      category: category(link(`${first}[href^="?"]`)?.slice(1) ?? ''),
      ...stats(index('size', 6), index('snatches', last - 2), index('seeders', last - 1), index('leechers', last)),
      published: date(text('div.sub').split('|').at(-1)?.split(' by ')[0]),
      downloadVolumeFactor: find('span.free').length ? 0 : 1,
    }
  })
})

const norbits = site('norbits', 'NorBits', 'norbits.net', async ({ request, q }, ids, category) => {
  const params = new URLSearchParams({ incldead: '1', fullsearch: '0', scenerelease: '0' })
  for (const id of ids)
    for (const [key, value] of new URLSearchParams(id))
      if (!params.getAll(key).includes(value)) params.append(key, value)
  const $ = html(await request(`browse.php?search=${encoded(q)}&${params}`))
  return rows($, '#torrentTable tr', ({ find, text, link, field, param, stats }) => {
    const main = `main_cat[]=${param(`${first}[href*="main_cat"]`, 'main_cat[]')}`
    const sub = param(`${first}[href*="sub2_cat"]`, 'sub2_cat[]')
    const cats = category(`${main}&sub2_cat[]=${sub}`)
    return {
      title: find(details).attr('title') || text(details),
      details: link(details),
      download: link(download),
      category: cats.length ? cats : category(main),
      published: date(field(5)),
      ...stats(7, 8, 9, 10),
      downloadVolumeFactor: find('img[title="100% freeleech"]').length
        ? 0
        : find('img[title=Halfleech]').length
          ? 0.5
          : find('img[title="90% Freeleech"]').length
            ? 0.1
            : 1,
    }
  })
})

const pretome = site(
  'pretome',
  'PreToMe',
  'pretome.info',
  async ({ q, request }, ids, category) => {
    const params = new URLSearchParams({ st: '1' })
    const tags = new Set<string>()
    for (const id of ids)
      for (const [key, value] of new URLSearchParams(id)) {
        if (key === 'tags') tags.add(value)
        else if (!params.getAll(key).includes(value)) params.append(key, value)
      }
    if (tags.size && !ids.some((id) => !id.includes('&'))) {
      params.set('tags', [...tags].join(','))
      params.set('tf', 'any')
    }
    const $ = html(await request(`browse.php?search=${encoded(q)}&${params}`))
    return rows($, 'tr.browse', ({ find, link, text, param, field, stats }) => {
      const cat = `cat[]=${param(first, 'cat[]')}`
      const tags = param(first, 'tags')
        .split(',')
        .flatMap((tag) => category(`${cat}&tags=${tag}`))
      return {
        title: find(details).attr('title') || text(details),
        details: link(details),
        download: link(download),
        category: tags.length ? tags : category(cat),
        ...stats(8, 9, 10, 11),
        published: date(field(6)),
        downloadVolumeFactor: 0,
      }
    })
  },
  { encoding: latin },
)

function browse(id: 'torrentbytes' | 'revolutiontt', name: string, host: string) {
  const bytes = id === 'torrentbytes'
  return site(
    id,
    name,
    host,
    async ({ q, request, base }, ids, category) => {
      const params = new URLSearchParams({ incldead: '1', [bytes ? 'sc' : 'titleonly']: '1' })
      for (const id of ids) params.set(`c${id}`, '1')
      const $ = html(
        await request(`browse.php?${params}&search=${bytes ? encoded(q) : encodeURIComponent(q)}`, {
          headers: { Referer: `${base}browse.php` },
        }),
      )
      return rows(
        $,
        bytes
          ? ':is(table, tbody):has(> tr > td.colhead) > tr:not(:has(td.colhead))'
          : '#torrents-table tr:has(.br_right)',
        ({ find, text, link, field, param, stats }) => {
          const title = bytes ? 'td:nth-child(2) a:nth-of-type(2)' : '.br_right > a'
          return {
            title: find(title).attr('title') || text(`${title} b`) || text(title),
            details: link(title),
            download: link(bytes ? 'td:nth-child(2) a' : 'td:nth-child(4) a'),
            category: category(param(bytes ? first : '.br_type > a', 'cat')),
            ...stats(7, 8, 9, 10),
            published: date(field(bytes ? 5 : 6)),
            downloadVolumeFactor: bytes && /F\s*L/.test(text('font[color=green]')) ? 0 : 1,
          }
        },
      )
    },
    bytes ? { encoding: latin } : {},
  )
}

export const tables = [
  bigbbs,
  bithdtv,
  iptorrents,
  norbits,
  pretome,
  browse('torrentbytes', 'TorrentBytes', 'www.torrentbytes.net'),
  browse('revolutiontt', 'RevolutionTT', 'revott.me'),
  sortable('immortalseed', 'ImmortalSeed', 'immortalseed.me'),
  sortable('xspeeds', 'XSpeeds', 'www.xspeeds.eu'),
]
