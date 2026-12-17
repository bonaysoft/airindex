import type { Hit } from '../types'
import { date, encoded, html, num, rows, site, size } from './common'

const bakabt = site(
  'bakabt',
  'BakaBT',
  'bakabt.me',
  async ({ q, request }, _, category) => {
    const $ = html(
      await request(
        'browse.php?only=0&hentai=1&incomplete=1&lossless=1&hd=1&multiaudio=1&bonus=1&reorder=1&q=' +
          encodeURIComponent(q),
      ),
    )
    const labels = [
      '',
      'Anime Series',
      'OVA',
      'Soundtrack',
      'Manga',
      'Anime Movie',
      'Live Action',
      'Artbook',
      'Music Video',
      'Light Novel',
    ]
    return rows($, '.torrents tr.torrent, .torrents tr.torrent_alt', ({ text, find, link, row }) => {
      const title = 'a.title, a.alt_title'
      const label = find('td.category span').attr('title') ?? ''
      return {
        title: text(title),
        details: link(title),
        download: link('.peers a'),
        category: find('td.name span.hentai').length ? [6000] : category(String(labels.indexOf(label))),
        seeders: num(text('.peers a')),
        leechers: num(row.find('.peers a').eq(1).text()),
        grabs: num(find('.peers').contents().first().text()),
        size: size(text('.size')),
        published: date(text('.added').replaceAll("'", '')),
        downloadVolumeFactor: find('span.freeleech').length ? 0 : 1,
      }
    })
  },
  {
    async resolve({ request }, url) {
      const $ = html(await request(url))
      const link = $('.download_link').attr('href')
      if (!link) throw Error('Missing BakaBT download link')
      return link
    },
  },
)

const libble = site('libble', 'Libble', 'libble.me', async ({ q, request }, ids, category) => {
  const params = new URLSearchParams({ order_by: 'time', order_way: 'desc', searchstr: q })
  for (const id of ids) params.set(`filter_cat[${id}]`, '1')
  const $ = html(await request(`torrents.php?${params}`))
  const hits: Hit[] = []
  $('table#torrent_table tr.group').each((_, node) => {
    const group = $(node)
    const album = group.find('strong > a[href*="torrents.php?id="]').first()
    const details = album.attr('href')
    const id = details?.match(/[?&]id=(\d+)/)?.[1]
    if (!id) return
    const artists = group
      .find('strong > a[href*="artist.php?id="]')
      .toArray()
      .map((a) => $(a).text().trim())
      .join(', ')
    const title = [artists, album.text().trim()].filter(Boolean).join(' - ')
    const cat = group.find('.cats_musicvideos').length ? '7' : group.find('.cats_libblemixtapes').length ? '2' : '1'
    hits.push(
      ...rows($, `#torrent_table tr.group_torrent.groupid_${id}`, ({ link, cell, stats }) => {
        const media = cell(1).children().eq(1).text().trim()
        const tags = media
          .split('/')
          .map((tag) => tag.trim())
          .filter((tag) => tag && !/^(Neutral|Freeleech)!$/.test(tag))
        return {
          title: tags.length ? `${title} [${tags.join(' / ')}]` : title,
          download: link('a[href*="torrents.php?action=download&id="]'),
          category: category(cat),
          details,
          published: date(cell(3).find('span').attr('title') || cell(3).text()),
          ...stats(4, 5, 6, 7),
          downloadVolumeFactor: /Neutral!|Freeleech!/.test(media) ? 0 : 1,
          uploadVolumeFactor: media.includes('Neutral!') ? 0 : 1,
        }
      }),
    )
  })
  return hits
})

const toloka = site(
  'toloka',
  'Toloka.to',
  'toloka.to',
  async ({ q, request }, ids, category) => {
    const params = new URLSearchParams({ o: '1', s: '2', nm: q.replaceAll('-', ' ') })
    for (const id of ids) params.append('f[]', id)
    const $ = html(await request(`tracker.php?${params}`))
    return rows($, 'table.forumline tr[class*="prow"]', ({ param, link, text, field, find }) => ({
      title: text('td:nth-child(3) > a'),
      details: link('td:nth-child(3) > a'),
      download: link('td:nth-child(6) > a'),
      category: category(param('td:nth-child(2) > a', 'f')),
      seeders: num(field(10)),
      leechers: num(field(11)),
      size: size(field(7)),
      published: date(field(13)),
      downloadVolumeFactor: find('img[src$="gold.gif"],img[src$="authors.gif"]').length
        ? 0
        : find('img[src$="silver.gif"]').length
          ? 0.5
          : find('img[src$="bronze.gif"]').length
            ? 0.75
            : 1,
    }))
  },
  { access: 'semi-private' },
)

const cp1251 = 'windows-1251'
const rutracker = site(
  'rutracker',
  'RuTracker.org',
  'rutracker.org',
  async ({ q, request }, ids, category) => {
    const hits: Hit[] = []
    const search = `forum/tracker.php?nm=${encoded(q.replace(/[^a-zа-яё0-9]+/gi, '%'), cp1251)}`
    for (let start = 0; start < Math.max(1, ids.length); start += 200) {
      const page = await request(search + (ids.length ? `&f=${ids.slice(start, start + 200).join(',')}` : ''))
      const $ = html(page)
      hits.push(
        ...rows($, 'table#tor-tbl tr:has(td.tor-size)', ({ find, param, link, text, cell, field }) => {
          const download = link('td.tor-size > a.tr-dl')
          const details = link('td.t-title-col a.tLink')
          if (!download || !details) return
          return {
            title: text('td.t-title-col a.tLink'),
            details: URL.parse(details, page.url)?.href,
            download: URL.parse(download, page.url)?.href,
            category: category(param('td.f-name-col a', 'f')),
            size: size(find('td.tor-size').attr('data-ts_text') ?? ''),
            seeders: num(text('td:nth-child(7) b')),
            leechers: num(field(8)),
            grabs: num(field(9)),
            published: date(cell(10).attr('data-ts_text')),
          }
        }),
      )
    }
    return hits
  },
  { access: 'semi-private', encoding: cp1251 },
)

const anidub = site(
  'anidub',
  'AniDUB',
  'tr.anidub.com',
  async ({ q, request, base }, ids, category) => {
    const story = q.toLowerCase().replace(/\bs0*(\d+)(?:e\d+)?\b/g, 'TV-$1')
    const params = new URLSearchParams({
      do: 'search',
      subaction: 'search',
      search_start: '1',
      full_search: '1',
      result_from: '1',
      story,
      titleonly: '0',
      searchuser: '',
      replyless: '0',
      replylimit: '0',
      searchdate: '0',
      beforeafter: 'after',
      sortby: '',
      resorder: 'desc',
      showposts: '1',
    })
    for (const id of ids.length ? ids : ['0']) params.append('catlist[]', id)
    const $ = html(
      q ? await request('index.php?do=search', { method: 'POST', body: params.toString() }) : await request('/'),
    )
    const links = new Set(
      $('#dle-content .searchitem h3 a, #dle-content .story_h h2 a')
        .toArray()
        .map((a) => $(a).attr('href')),
    )
    const hits: Hit[] = []
    for (const href of [...links].slice(0, 12)) {
      const url = href && URL.parse(href, base)
      if (!url || url.origin !== new URL(base).origin) continue
      const show = html(await request(url.href))
      const title = show('#news-title').text().trim()
      if (!title) continue
      const folder = url.pathname.split('/')[1]
      const id =
        (
          { xxx: '13', manga: '15', ost: '16', podcast: '17', dorama: '9', anons_ongoing: '12' } as Record<
            string,
            string
          >
        )[folder] ?? '2'
      const published = date(show('.story_inf > li:nth-child(2)').text())
      hits.push(
        ...rows(show, '#tabs .torrent_c [id^=torrent_]', ({ row, text }) => {
          const tid = row.attr('id')?.match(/^torrent_(\d+)_info$/)?.[1]
          if (!tid) return
          const quality = row.parent().attr('id')
          return {
            title: quality ? `${title} [${quality}]` : title,
            details: url.href,
            download: `engine/download.php?id=${tid}`,
            category: category(id),
            published,
            size: size(text('.list.down > .red')),
            seeders: num(text('.li_distribute_m')),
            leechers: num(text('.li_swing_m')),
            grabs: num(text('.li_download_m')),
          }
        }),
      )
    }
    return hits
  },
  { access: 'semi-private' },
)

export const special = [anidub, bakabt, libble, rutracker, toloka]
