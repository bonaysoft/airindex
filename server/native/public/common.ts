import { load } from 'cheerio/slim'
import type { Context, Hit } from '../types'

export function bytes(text: string) {
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*([kmgtкмгт])i?[bб]/i)
  if (!m) return undefined
  const exponent = ('kmgtкмгт'.indexOf(m[2].toLowerCase()) % 4) + 1
  return Math.round(Number(m[1].replace(',', '.')) * 1024 ** exponent)
}

export function magnet(hash: string, title: string) {
  if (!/^(?:[a-f0-9]{40}|[a-z2-7]{32})$/i.test(hash)) throw new Error('Missing or invalid info hash')
  return `magnet:?xt=urn:btih:${hash}&dn=${encodeURIComponent(title)}`
}

export async function html(ctx: Context, path: string) {
  return load((await ctx.request(path)).text)
}

export function required(value?: string) {
  if (!value) throw new Error('No download found on the release page')
  return value
}

export async function expand<T>(items: T[], visit: (item: T) => Promise<Hit[]>, limit = 10) {
  const hits: Hit[] = []
  const limited = items.slice(0, limit)
  let failure: unknown
  for (let i = 0; i < limited.length; i += 3) {
    const results = await Promise.allSettled(limited.slice(i, i + 3).map(visit))
    for (const r of results) {
      if (r.status === 'fulfilled') hits.push(...r.value)
      else failure = r.reason
    }
  }
  if (failure && !hits.length) throw failure
  return hits
}

export function mediaCategory(title: string) {
  if (/\b(ost|soundtrack|flac|mp3 songs?|audio songs?|musica)\b/i.test(title)) return [3000]
  if (/documental/i.test(title)) return [5080]
  const tv = /\b(s\d+|ep\s*\(?\d+|season|temporada|s[eé]ries?|episode)\b|s\d+e\d+|\b\d{1,2}x\d{1,3}\b/i.test(title)
  if (/2160p|4k|uhd/i.test(title)) return [tv ? 5045 : 2045]
  if (/1080p|720p|\bhd\b/i.test(title)) return [tv ? 5040 : 2040]
  return [tv ? 5000 : 2000]
}
