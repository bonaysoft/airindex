import { load } from 'cheerio/slim'
import type { Adapter, Context, Hit } from '../types'
import { bytes, expand, html, magnet, mediaCategory, required } from './common'

const anidexMap = [8000, 5070, 5070, 5070, 5070, 5070, 7020, 7030, 7030, 3010, 3040, 3020, 4050, 4010, 6060, 6000, 8000]
const anidex: Adapter = {
  id: 'anidex',
  name: 'Anidex',
  base: 'https://anidex.info/',
  access: 'public',
  fields: [],
  categories: [...new Set(anidexMap)],
  async search(ctx) {
    const categories = anidexMap.flatMap((code, id) =>
      id && (ctx.cat.includes(code) || ctx.cat.includes(Math.floor(code / 1000) * 1000)) ? [id] : [],
    )
    const filter = categories.length ? `&id=${categories.join(',')}` : ''
    const $ = await html(
      ctx,
      `?page=search&s=upload_timestamp&o=desc&group_id=0&q=${encodeURIComponent(ctx.q)}${filter}`,
    )
    return $('#content table tbody tr')
      .toArray()
      .flatMap((row) => {
        const cells = $(row).find('td')
        const title = cells.eq(2).find('span').attr('title')?.trim() || cells.eq(2).text().trim()
        const download = $(row).find('a[href^="/dl/"]').attr('href')
        const magnet = $(row).find('a[href^="magnet:?"]').attr('href')
        const id = new URL(cells.eq(0).find('a').attr('href') || '', ctx.base).searchParams.get('id')
        const count = (idx: number) => Number(cells.eq(idx).text().replaceAll(',', '')) || 0
        if (!title || (!download && !magnet)) return []
        return [
          {
            title,
            download,
            magnet,
            details: cells.eq(2).find('a').attr('href'),
            size: bytes(cells.eq(6).text()),
            category: [anidexMap[Number(id)] ?? 8000],
            published: cells.eq(7).attr('title'),
            seeders: count(8),
            leechers: count(9),
            grabs: count(10),
          },
        ]
      })
  },
}

const audioBookBay: Adapter = {
  id: 'audiobookbay',
  name: 'AudioBook Bay',
  resolvesMagnet: true,
  base: 'https://audiobookbay.lu/',
  access: 'public',
  fields: [],
  categories: [3030],
  async search(ctx) {
    const $ = await html(ctx, ctx.q ? `?s=${encodeURIComponent(ctx.q)}&tt=1` : '/')
    $('div.post.re-ab').each((_, post) => {
      const encoded = $(post).text().trim()
      $(post).html(Buffer.from(encoded, 'base64').toString('utf8'))
    })
    return $('div.post .postTitle h2 a[href]')
      .toArray()
      .map((a) => {
        const details = $(a).attr('href')
        const info = $(a).closest('.post').find('.postContent').text()
        return {
          title: $(a).text().trim(),
          details,
          download: details,
          category: [3030],
          size: bytes(info.split(/File Size:/i).pop() || ''),
          published: info.match(/Posted:\s*(\d{1,2} \w{3} \d{4})/i)?.[1],
        }
      })
  },
  async resolve(ctx, url) {
    const $ = await html(ctx, url)
    const hash = $('td:contains("Info Hash:") ~ td').first().text().trim()
    return magnet(hash, $('.postTitle h1').text().trim())
  },
}
const epubLibre: Adapter = {
  id: 'epublibre',
  name: 'EpubLibre',
  resolvesMagnet: true,
  base: 'https://www.epublibre.org/',
  access: 'public',
  fields: [],
  categories: [7020],
  async search(ctx) {
    const page = await ctx.request(`catalogo/index/0/nuevo/todos/sin/todos/${encodeURIComponent(ctx.q || '--')}/ajax`, {
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    })
    const catalogue: { contenido: string } = JSON.parse(page.text)
    const $ = load(catalogue.contenido)
    return $('div.span2')
      .toArray()
      .flatMap((row) => {
        const details = $(row).find('a[href]').attr('href')
        const title = [$(row).find('h2').text(), $(row).find('h1').text()]
          .map((s) => s.trim())
          .filter(Boolean)
          .join(' - ')
        return details && title ? [{ title, details, download: details, category: [7020] }] : []
      })
  },
  async resolve(ctx, url) {
    const $ = await html(ctx, url)
    return required($('a#en_desc').attr('href'))
  },
}

const hdrTorrent: Adapter = {
  id: 'hdrtorrent',
  name: 'HDRTorrent',
  base: 'https://hdrtorrents.net/',
  access: 'public',
  fields: [],
  categories: [2000, 2040, 2045, 5000, 5040, 5045, 5080],
  async search(ctx) {
    const $ = await html(ctx, ctx.q ? `index.php?busca=${encodeURIComponent(ctx.q)}` : '/')
    return expand($('div.col a.media-card-link[href]').toArray(), async (el) => {
      const details = required($(el).attr('href'))
      const doc = await html(ctx, details)
      const size = bytes(doc('div.infos p').text())
      const published = doc('meta[property="article:published_time"]').attr('content')
      return doc('a[href^="magnet:?"]')
        .toArray()
        .map((a) => {
          const variant = doc(a)
            .parent()
            .text()
            .replace(/DOWNLOAD TORRENT|MAGNET/gi, '')
            .trim()
          const title = [$(el).text().trim(), variant].join(' ').trim()
          return { title, details, size, published, category: mediaCategory(title), magnet: doc(a).attr('href') }
        })
    })
  },
}

async function tamilTopics(ctx: Context) {
  if (!ctx.q) {
    const $ = await html(ctx, '/')
    return $('a[href*="/forums/topic/"]')
      .toArray()
      .map((a) => required($(a).attr('href')).split(/#|[?&]do=/)[0])
  }
  const page = await ctx.request(
    `search/api/search.php?q=${encodeURIComponent(ctx.q)}&page=1&per_page=100&sort=newest`,
    { headers: { Referer: ctx.base } },
  )
  const data: { results: { tid: number; title: string; starter_role: string }[] } = JSON.parse(page.text)
  return data.results
    .filter((r) => r.tid >= 1000 && r.starter_role)
    .map((r) => {
      const slug = load(r.title)
        .text()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/[\s_-]+/g, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase()
      return `index.php?/forums/topic/${r.tid}-${slug || 't'}/`
    })
}

const tamilMv: Adapter = {
  id: 'tamilmv',
  name: '1TamilMV',
  base: 'https://www.1tamilmv.de/',
  access: 'public',
  fields: [],
  categories: [2000, 2040, 2045, 3000, 5000, 5040, 5045],
  async search(ctx) {
    return expand([...new Set(await tamilTopics(ctx))], async (details) => {
      const page = await ctx.request(details, { headers: { Referer: ctx.base } })
      const $ = load(page.text)
      const magnets = $('a[href^="magnet:?"]').toArray()
      const links = $('a[href]')
        .toArray()
        .filter(
          (a) =>
            $(a).is('a[data-fileext="torrent"],a[href*="attachment.php?id="],a[href$=".torrent"]') ||
            /\.torrent$/i.test($(a).text().trim()),
        )
      return (links.length ? links : magnets).flatMap((a, i) => {
        const filename = links.length
          ? $(a).text().trim() || $(a).attr('title')
          : URL.parse($(a).attr('href') || '')?.searchParams.get('dn')
        const title = (filename || $('h1').text().trim()).replace(/\.torrent$/i, '')
        if (!title || /\bsample\b/i.test(title)) return []
        const magnet = magnets[i] ? $(magnets[i]).attr('href') : undefined
        return [
          {
            title,
            details,
            download: links.length ? $(a).attr('href') : undefined,
            magnet,
            category: mediaCategory(title),
            published: $('time[datetime]').attr('datetime'),
            size: bytes(title),
          },
        ]
      })
    })
  },
}

async function lostFilmSources(ctx: Context) {
  if (!ctx.q) {
    const $ = await html(ctx, 'new')
    return $('div.row a[href]')
      .toArray()
      .map((a) => required($(a).attr('href')))
  }
  const query = ctx.q.replace(/\bS\d+(?:E\d+)?\b/i, '').trim()
  const body = new URLSearchParams({ act: 'common', type: 'search', val: query }).toString()
  const response = await ctx.request('ajaxik.php', { method: 'POST', body })
  const json: { data: { series?: { link: string }[] } } = JSON.parse(response.text)
  const season = ctx.q.match(/\bS(\d+)/i)?.[1]
  return (json.data?.series ?? []).map(
    (s) => s.link.replace(/\/$/, '') + (season ? `/season_${Number(season)}` : '/seasons'),
  )
}

const lostFilm: Adapter = {
  id: 'lostfilm',
  name: 'LostFilm.tv',
  base: 'https://www.lostfilm.tv/',
  access: 'semi-private',
  fields: ['cookie'],
  categories: [5000],
  async search(ctx) {
    const sources = await lostFilmSources(ctx)
    const episodes = await Promise.all(
      [...new Set(sources)].slice(0, 4).map(async (details) => {
        const $ = await html(ctx, details)
        return $('.external-btn[onclick]')
          .toArray()
          .flatMap((btn) => {
            const id = $(btn)
              .attr('onclick')
              ?.match(/PlayEpisode\('(\d+)(\d{3})(\d{3})'\)/i)
            if (!id) return []
            const [c, s, e] = id.slice(1).map(Number)
            const filter = ctx.q.match(/\bS(\d+)(?:E(\d+))?/i)
            if (filter && (Number(filter[1]) !== s || (filter[2] && Number(filter[2]) !== e))) return []
            return [{ details, c, s, e: e || 999 }]
          })
      }),
    )
    return expand(
      episodes.flat(),
      async ({ details, c, s, e }): Promise<Hit[]> => {
        const page = await html(ctx, `v_search.php?c=${c}&s=${s}&e=${e}`)
        const redirect = page('meta[content*="url="]')
          .attr('content')
          ?.match(/url=['"]?([^'"]+)/i)?.[1]
        if (!redirect) throw new Error('Missing LostFilm tracker redirect. Check the session cookie.')
        const $ = await html(ctx, redirect)
        const series = $('.inner-box--subtitle')
          .text()
          .replace(/,[^,]*$/, '')
          .trim()
        const code = `S${String(s).padStart(2, '0')}${e === 999 ? '' : `E${String(e).padStart(2, '0')}`}`
        return $('.inner-box--item')
          .toArray()
          .flatMap((row) => {
            const download = $(row).find('.inner-box--link a').attr('href')
            const desc = $(row).find('.inner-box--desc').text()
            const quality = desc.match(/Видео:\s*(.+?)\.\s*Размер:/)?.[1] || ''
            return download
              ? [
                  {
                    title: [series, code, quality, 'RUS (LostFilm)'].join(' '),
                    details,
                    download,
                    category: [5000],
                    size: bytes(desc),
                  },
                ]
              : []
          })
      },
      6,
    )
  },
}

export const htmlSites = [anidex, audioBookBay, epubLibre, hdrTorrent, tamilMv, lostFilm]
