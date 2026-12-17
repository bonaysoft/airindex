import { createHash } from 'node:crypto'
import { load } from 'cheerio/slim'
import type { Adapter, Context, Hit } from '../types'
import { bytes, expand, html, mediaCategory, required } from './common'

type Entry = { details: string; title: string; size?: number; published?: string }

function searchTerm(q: string) {
  return (
    q
      .replace(/\b(?:S\d+E\d+|\d+x\d+|español|castellano|spanish|spa)\b/gi, ' ')
      .replace(/[._-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || q
  )
}

function date(text: string) {
  const iso = text.match(/\d{4}-\d{2}-\d{2}/)?.[0]
  if (iso) return iso
  return text
    .trim()
    .match(/\d{2}-\d{2}-\d{4}/)?.[0]
    .split('-')
    .reverse()
    .join('-')
}

function matchingEpisodes(q: string, hits: Hit[]) {
  const seasonEpisode = q.match(/\b(?:S(\d+)E(\d+)|(\d{1,2})x(\d{1,3}))\b/i)
  if (!seasonEpisode) return hits
  const season = Number(seasonEpisode[1] || seasonEpisode[3])
  const number = Number(seasonEpisode[2] || seasonEpisode[4])
  return hits.filter((hit) => {
    const match = hit.title.match(/\bS(\d+)E(\d+)(?:-E(\d+))?\b/i)
    return match && Number(match[1]) === season && number >= Number(match[2]) && number <= Number(match[3] || match[2])
  })
}

function episode(entry: Entry, label: string, download: string): Hit {
  const code = label.replace(
    /\b(\d{1,2})x(\d{1,3})(?:\s*(?:-|al)\s*(?:\d+x)?(\d{1,3})\b)?/i,
    (_, season: string, ep: string, end?: string) =>
      `S${season.padStart(2, '0')}E${ep.padStart(2, '0')}${end ? `-E${end.padStart(2, '0')}` : ''}`,
  )
  const title = code.includes(entry.title) ? code : `${entry.title} ${code}`
  return { ...entry, title, download, category: mediaCategory(`serie ${title}`) }
}

const divxTotal: Adapter = {
  id: 'divxtotal',
  name: 'DivxTotal',
  base: 'https://divxtotal.foo/',
  access: 'public',
  fields: [],
  categories: [2000, 2030, 2040, 2045, 2060, 2070, 4000, 5000, 5040, 5045, 8010],
  async search(ctx) {
    const $ = await html(ctx, `page/1/?s=${encodeURIComponent(searchTerm(ctx.q))}`)
    const series: Entry[] = []
    const movies: Hit[] = []
    $('table.table tbody tr').each((_, row) => {
      const anchor = $(row).find('a').first()
      const details = anchor.attr('href')
      const title = anchor.text().trim()
      if (!details || !title) return
      const cells = $(row).find('td')
      const entry = { details, title, published: date(cells.eq(2).text()), size: bytes(cells.eq(3).text()) }
      const slug = new URL(details, ctx.base).pathname.split('/')[1]
      if (slug === 'series') series.push(entry)
      else {
        const category: Record<string, number> = {
          peliculas: 2030,
          'peliculas-hd': 2040,
          'peliculas-3-d': 2060,
          'peliculas-dvdr': 2070,
          programas: 4000,
          otros: 8010,
        }
        movies.push({ ...entry, download: details, category: category[slug] ? [category[slug]] : mediaCategory(title) })
      }
    })
    const episodes = await expand(series, async (entry) => {
      const doc = await html(ctx, entry.details)
      return doc('table.rwd-table tr')
        .toArray()
        .flatMap((row) => {
          const download = doc(row).find('a[href*="/download_tt.php"]').attr('href')
          return download ? [episode(entry, doc(row).find('a').first().text().trim(), download)] : []
        })
    })
    return matchingEpisodes(ctx.q, movies.concat(episodes))
  },
  async resolve(ctx, url) {
    if (new URL(url).pathname.endsWith('/download_tt.php')) return url
    const $ = await html(ctx, url)
    return required($('a[href*="/download_tt.php"]').attr('href'))
  },
}

const mejorTorrent: Adapter = {
  id: 'mejortorrent',
  name: 'MejorTorrent',
  base: 'https://www48.mejortorrent.eu/',
  access: 'public',
  fields: [],
  categories: [2000, 2040, 2045, 3000, 5000, 5040, 5045, 5080],
  async search(ctx) {
    const q = searchTerm(ctx.q).replace(/[^\p{L}\p{N}]+/gu, '%')
    const $ = await html(ctx, q ? `busqueda/page/1?q=${encodeURIComponent(q)}` : 'torrents')
    const entries = new Map<string, Entry>()
    $(q ? '[class~="w-11/12"] > div > a[href]' : '.gap-y-3 > div:first-child > div:first-child > * > a[href]').each(
      (_, a) => {
        const details = required($(a).attr('href'))
        const title = $(a).text().replace(/\s+/g, ' ').trim()
        entries.set(details, { details, title })
      },
    )
    const hits = await expand([...entries.values()], async (entry) => {
      const doc = await html(ctx, entry.details)
      const rows = doc('tr.border')
      if (rows.length)
        return rows.toArray().flatMap((row) => {
          const cells = doc(row).children()
          const download = cells.last().find('a').attr('href')
          const published = date(cells.eq(2).text())
          return download ? [episode({ ...entry, published }, cells.eq(1).text().trim(), download)] : []
        })
      const download = doc('a.ml-2').attr('href')
      return download ? [{ ...entry, download, category: mediaCategory(`${entry.details} ${entry.title}`) }] : []
    })
    return matchingEpisodes(ctx.q, hits)
  },
}

function proof(challenge: string) {
  if (!challenge || challenge.length > 256) throw Error('Invalid DonTorrent challenge')
  for (let i = 0; i < 65536; i++) {
    const digest = createHash('sha256')
      .update(challenge + i)
      .digest()
    if (digest[0] === 0 && digest[1] < 16) return String(i)
  }
  throw Error('DonTorrent challenge exceeded the work limit')
}
async function donRequest(ctx: Context, data: Record<string, string>) {
  const result = await ctx.request('api_validate_pow.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  const json = JSON.parse(result.text)
  if (!json.success) throw Error('DonTorrent did not authorize this download')
  return json
}

const donTorrent: Adapter = {
  id: 'dontorrent',
  name: 'DonTorrent',
  base: 'https://dontorrent.bargains/',
  access: 'public',
  fields: [],
  categories: [2000, 2040, 2045, 5000, 5040, 5045, 5080],
  async search(ctx) {
    const body = new URLSearchParams({ valor: searchTerm(ctx.q), Buscar: 'Buscar', p: '1' }).toString()
    const page = ctx.q
      ? await ctx.request('buscar', { method: 'POST', body, headers: { Referer: ctx.base } })
      : await ctx.request('ultimos')
    const $ = load(page.text)
    const entries = new Map<string, Entry>()
    $(ctx.q ? '#buscador li > span > a[href]' : '#ultimos_torrents a.text-primary[href]').each((_, a) => {
      const details = required($(a).attr('href'))
      const title = [$(a).text().trim(), $(a).next('span').text().trim()].join(' ').trim()
      entries.set(details, { details, title })
    })
    const hits = await expand([...entries.values()], async (entry) => {
      const doc = await html(ctx, entry.details)
      return doc('.descargar .card-body a.protected-download, .descargar .card-body .text-center a[href]')
        .toArray()
        .flatMap((a) => {
          const button = doc(a)
          const id = button.attr('data-content-id')
          const tabla = button.attr('data-tabla')
          const link = new URL(entry.details, ctx.base)
          if (id && tabla && /^\d+$/.test(id)) {
            link.searchParams.set('content_id', id)
            link.searchParams.set('tabla', tabla)
          }
          const download = id && tabla ? link.href : button.attr('href')
          if (!download || download.startsWith('#')) return []
          const row = button.closest('tr')
          if (row.length) {
            const published = date(row.find('td').eq(2).text())
            const hit = episode({ ...entry, published }, row.find('td').first().text().trim(), download)
            if (entry.details.includes('/documental/')) hit.category = [5080]
            return [hit]
          }
          return [
            {
              ...entry,
              download,
              category: mediaCategory(`${entry.details} ${entry.title}`),
              size: bytes(button.closest('.card-body').text()),
            },
          ]
        })
    })
    return matchingEpisodes(ctx.q, hits)
  },
  async resolve(ctx, url) {
    const params = new URL(url).searchParams
    const content_id = params.get('content_id')
    const tabla = params.get('tabla')
    if (!content_id || !tabla) return url
    const gen = await donRequest(ctx, { action: 'generate', content_id, tabla })
    const challenge = required(gen.challenge)
    const result = await donRequest(ctx, { action: 'validate', challenge, nonce: proof(challenge) })
    return required(result.download_url)
  },
}
export const spanishSites = [divxTotal, mejorTorrent, donTorrent]
