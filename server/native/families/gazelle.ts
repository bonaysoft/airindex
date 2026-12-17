import { load } from 'cheerio/slim'
import type { Adapter, Context, Hit } from '../types'
import { categories, category, filters } from './categories'
import { date, json, number, record, required, rows, torrentId } from './common'

type Auth = 'cookie' | 'token' | 'key' | 'games'
type Row = Record<string, unknown>
function headers(auth: Auth, { credentials }: Context): Record<string, string> {
  switch (auth) {
    case 'cookie':
      return {}
    case 'token':
      return { Authorization: `token ${credentials.apikey}` }
    case 'key':
      return { Authorization: credentials.apikey }
    case 'games':
      return { 'X-API-Key': credentials.apikey }
  }
}

function decode(str: string) {
  return str.includes('&') ? load(str.replaceAll('<', '&lt;')).root().text() : str
}

function enabled(value: unknown) {
  return value === true || value === 1 || value === '1' || value === 'true'
}

const cinemaMedia: Record<string, number> = {
  SD: 2030,
  '720p': 2040,
  '1080p': 2040,
  '2160p': 2045,
  '4k': 2045,
  'DVD-R': 2070,
  BDMV: 2050,
}
function codeFor(id: string, g: Row, t: Row) {
  const code = category(id, t.category ?? g.category)
  if (id === 'simurg' && !code) {
    if (['CBR', 'CBZ'].includes(String(t.format))) return 7030
    if (['MP3', 'M4B'].includes(String(t.format))) return 3030
    return 7020
  }
  if (id === 'secretcinema' && code !== 3000) return cinemaMedia[String(t.media)] ?? 2000
  if (id === 'greatposterwall') return cinemaMedia[String(t.resolution)] ?? 2000
  return code ?? category(id, 1)
}

function titleFor(id: string, g: Row, t: Row) {
  if (id === 'greatposterwall' && typeof t.fileName === 'string' && t.fileName.trim()) return decode(t.fileName.trim())
  if (id === 'secretcinema' && typeof t.releaseName === 'string' && /\b(?:19|20)\d{2}\b/.test(t.releaseName))
    return decode(t.releaseName)
  const name = required(g.groupName || t.fileName)
  const parts = [
    g.artist ? `${g.artist} -` : null,
    name,
    Number(g.groupYear) > 0 ? `[${g.groupYear}]` : null,
    g.releaseType && g.releaseType !== 'Unknown' ? `[${g.releaseType}]` : null,
  ]
  const flags = [
    t.format,
    t.encoding,
    t.media,
    t.resolution,
    t.source,
    t.container,
    t.codec,
    t.audio,
    t.processing,
    t.remasterTitle,
  ]
  return decode([...parts, flags.filter(Boolean).join(' / ')].filter(Boolean).join(' '))
}

function browse(id: string, response: Row): Hit[] {
  return rows(response.results).flatMap((group) => {
    const torrents = Array.isArray(group.torrents) ? rows(group.torrents) : [group]
    return torrents.map((t) => {
      const key = torrentId(t.torrentId)
      const code = codeFor(id, group, t)
      const gpw = id === 'greatposterwall'
      const neutral = enabled(t.isNeutralLeech) || enabled(t.isFreeload) || (gpw && Number(t.freeType) === 2)
      const free = neutral || enabled(t.isFreeleech) || enabled(t.isPersonalFreeleech)
      const discount = gpw
        ? ({ 1: 0, 11: 0.75, 12: 0.5, 13: 0.25 } as Record<number, number>)[Number(t.freeType)]
        : undefined
      const time =
        gpw && typeof t.time === 'string' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(t.time)
          ? `${t.time.replace(' ', 'T')}+08:00`
          : t.time
      return {
        title: titleFor(id, group, t),
        download: `/torrents.php?action=download&id=${key}`,
        details: `/torrents.php?torrentid=${key}`,
        category: code ? [code] : [],
        published: date(time || group.groupTime),
        size: number(t.size),
        grabs: number(t.snatches),
        seeders: number(t.seeders),
        leechers: number(t.leechers),
        downloadVolumeFactor: free ? 0 : (discount ?? 1),
        uploadVolumeFactor: neutral ? 0 : 1,
      }
    })
  })
}

function games(ctx: Context, response: Row): Hit[] {
  return Object.entries(response).flatMap(([groupId, value]) => {
    const group = record(value)
    if (!group.Torrents) return []
    const platforms = rows(group.Artists ?? []).flatMap((a) => category('gazellegamesapi', a.name) ?? [])
    return Object.values(record(group.Torrents)).map((value) => {
      const t = record(value)
      const key = torrentId(t.ID)
      const fallback = category('gazellegamesapi', t.CategoryID)
      const free = Number(t.FreeTorrent)
      const params = new URLSearchParams({
        action: 'download',
        id: key,
        torrent_pass: ctx.credentials.passkey,
        authkey: ctx.credentials.authkey,
      })
      return {
        title: decode(
          [required(t.ReleaseTitle), t.RemasterTitle, t.Format, t.Encoding, t.Region, t.Language]
            .filter(Boolean)
            .join(' '),
        ),
        download: `/torrents.php?${params}`,
        details: `/torrents.php?torrentid=${key}&id=${torrentId(groupId)}`,
        category: platforms.length ? [...new Set(platforms)] : fallback ? [fallback] : [],
        published: date(t.Time),
        size: number(t.Size),
        grabs: number(t.Snatched),
        seeders: number(t.Seeders),
        leechers: number(t.Leechers),
        downloadVolumeFactor: free >= 1 ? 0 : 1,
        uploadVolumeFactor: free >= 2 ? 0 : 1,
      }
    })
  })
}

export function gazelle(name: string, domain: string, auth: Auth): Adapter {
  const isGames = auth === 'games'
  const id = isGames ? 'gazellegamesapi' : name.toLowerCase()
  const codes = categories(id)
  if (id === 'secretcinema') codes.push(...new Set(Object.values(cinemaMedia)))
  if (id === 'greatposterwall') codes.push(2030, 2040, 2045)
  return {
    id,
    name,
    base: `https://${domain}/`,
    access: 'private',
    fields: auth === 'cookie' ? ['cookie'] : isGames ? ['apikey', 'passkey', 'authkey'] : ['apikey'],
    categories: codes,
    async search(ctx) {
      const params = new URLSearchParams({ order_by: 'time', order_way: 'desc' })
      if (ctx.q) params.set('searchstr', ctx.q.replaceAll('.', ' '))
      const movieFilter =
        (id === 'greatposterwall' || id === 'secretcinema') && ctx.cat.some((code) => code >= 2000 && code < 3000)
      const cats = filters(id, movieFilter ? [...ctx.cat, 2000] : ctx.cat)
      if (isGames) {
        params.set('request', 'search')
        params.set('search_type', 'torrents')
        for (const [i, cat] of cats.filter((cat) => !/^\d+$/.test(cat)).entries()) params.set(`artistcheck[${i}]`, cat)
      } else {
        params.set('action', 'browse')
        for (const cat of cats) params.set(`filter_cat[${cat}]`, '1')
      }
      const page = await ctx.request((isGames ? '/api.php?' : '/ajax.php?') + params, { headers: headers(auth, ctx) })
      const data = record(json(page))
      if (data.status === 'failure') throw Error('Tracker rejected the search')
      if (isGames && Array.isArray(data.response) && !data.response.length) return []
      const response = record(data.response)
      return isGames ? games(ctx, response) : browse(id, response)
    },
    async resolve(ctx, url) {
      return (await ctx.request(url, { headers: headers(auth, ctx), download: true })).bytes
    },
  }
}
