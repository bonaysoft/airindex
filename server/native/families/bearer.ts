import type { Adapter, Context } from '../types'
import { categories, category, filters } from './categories'
import { date, json, number, record, required, rows, torrentId } from './common'

const accept = { Accept: 'application/json' }
async function authorize(ctx: Context, speed: boolean) {
  const { username, email, password, pid } = ctx.credentials
  const page = speed
    ? await ctx.request('/api/login', {
        method: 'POST',
        headers: { ...accept, 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: email, password }),
      })
    : await ctx.request('/api/v1/jackett/auth', {
        method: 'POST',
        headers: accept,
        body: new URLSearchParams({ username, password, pid }).toString(),
      })
  const { token } = record(json(page))
  if (typeof token !== 'string' || !token.trim()) throw Error('Tracker authentication failed')
  return { ...accept, Authorization: `Bearer ${token}` }
}

async function download(ctx: Context, url: string, speed: boolean) {
  const headers = await authorize(ctx, speed)
  return (await ctx.request(url, { headers, download: true })).bytes
}

export function speedApp(name: string, domain: string): Adapter {
  const id = name.toLowerCase()
  return {
    id,
    name,
    base: `https://${domain}/`,
    access: 'private',
    fields: ['email', 'password'],
    categories: categories(id),
    async search(ctx) {
      const params = new URLSearchParams({
        itemsPerPage: '100',
        includingDead: '1',
        sort: 'torrent.createdAt',
        direction: 'desc',
      })
      if (ctx.q) params.set('search', ctx.q)
      for (const cat of filters(id, ctx.cat)) params.append('categories[]', cat)
      const headers = await authorize(ctx, true)
      const data = json(await ctx.request(`/api/torrent?${params}`, { headers }))
      return rows(data).map((r) => {
        const code = category(id, record(r.category).id)
        return {
          title: required(r.name)
            .replace(/\[REQUEST(?:ED)?\]/gi, '')
            .trim(),
          download: `/api/torrent/${torrentId(r.id)}/download`,
          details: required(r.url),
          category: code ? [code] : [],
          published: date(r.created_at),
          size: number(r.size),
          grabs: number(r.times_completed),
          seeders: number(r.seeders),
          leechers: number(r.leechers),
          downloadVolumeFactor: number(r.download_volume_factor),
          uploadVolumeFactor: number(r.upload_volume_factor),
        }
      })
    },
    resolve: (ctx, url) => download(ctx, url, true),
  }
}

function avistaCategories(id: string, r: Record<string, unknown>) {
  if (id === 'exoticaz') return Object.keys(record(r.category)).flatMap((key) => category(id, key) ?? [])
  if (id === 'animez') {
    const code = category(id, r.format)
    return code ? [code] : []
  }
  const type = String(r.type).toUpperCase()
  if (type === 'MUSIC') return [3000]
  if (type !== 'MOVIE' && type !== 'TV-SHOW') return []
  const base = type === 'MOVIE' ? 2000 : 5000
  const quality = String(r.video_quality).toLowerCase()
  return [base + (quality === '2160p' ? 45 : /^(1080[pi]|720p)$/.test(quality) ? 40 : 30)]
}

export function avista(name: string): Adapter {
  const id = name.toLowerCase()
  const anime = id === 'animez'
  return {
    id,
    name,
    base: `https://${id}.to/`,
    access: 'private',
    fields: ['username', 'password', 'pid'],
    categories: categories(id),
    async search(ctx) {
      const params = new URLSearchParams({ limit: '50', search: ctx.q })
      const keys = filters(id, ctx.cat)
      if (anime) {
        for (const key of keys) params.append('format[]', key)
      } else {
        params.set('in', '1')
        if (id !== 'exoticaz' && !ctx.cat.some((code) => code % 1000 === 0)) {
          const qualities = new Set(ctx.cat.map((code) => code % 1000))
          if (qualities.has(45)) params.append('video_quality[]', '6')
          if (qualities.has(40)) for (const value of ['2', '7', '3']) params.append('video_quality[]', value)
          if (qualities.has(30)) params.append('video_quality[]', '1')
        }
        params.set(id === 'exoticaz' ? 'category' : 'type', keys.length === 1 ? keys[0] : '0')
      }
      const headers = await authorize(ctx, false)
      const data = record(json(await ctx.request(`/api/v1/jackett/torrents?${params}`, { headers })))
      return rows(data.data).map((r) => ({
        title: required((anime && r.release_title) || r.file_name),
        download: required(r.download),
        details: required(r.url),
        category: avistaCategories(id, r),
        published: date(r.created_at_iso),
        size: number(r.file_size),
        grabs: number(r.completed),
        seeders: number(r.seed),
        leechers: number(r.leech),
        downloadVolumeFactor: number(r.download_multiply),
        uploadVolumeFactor: number(r.upload_multiply),
      }))
    },
    resolve: anime ? (ctx, url) => download(ctx, url, false) : undefined,
  }
}
