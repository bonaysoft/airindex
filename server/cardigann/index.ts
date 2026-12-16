import rules from '../../artifacts/rules.json'
import { digest } from '../auth'
import { extract, filter, type Reader, readers } from './fields'
import { type Rule, render, type Vars } from './rules'
import { session } from './session'
import { validateTorrent } from './torrent'
import { decode, encode, magnet, request, target } from './transport'

const platforms = new Map<string, Rule>(Object.entries(rules) as unknown as [string, Rule][])
export function site(id: string) {
  const rule = platforms.get(id)
  if (!rule) throw Error('Unknown tracker')
  return rule
}
export function directOnly(platform: string) {
  return platform.startsWith('bt:') && !platforms.get(platform)?.login
}
export function accepts(categories: number[], id: number) {
  return !categories.length || categories.includes(id) || categories.includes(Math.floor(id / 1000) * 1000)
}
export const groups = ['Console', 'Movies', 'Audio', 'PC', 'TV', 'XXX', 'Books', 'Other']
function count(text?: string) {
  const v = text?.replaceAll(',', '')
  if (v && /^\d+$/.test(v) && Number.isSafeInteger(+v)) return +v
}
function size(text?: string) {
  const match = /^([\d,.]+)\s*([kmgtp]?)i?b?\b/i.exec(text ?? '')
  if (!match) return
  const value = Math.round(Number(match[1].replaceAll(',', '')) * 1024 ** ' kmgtp'.indexOf(match[2].toLowerCase()))
  if (value > 0 && Number.isSafeInteger(value)) return value
}
function date(text?: string) {
  if (!text || text === 'now') return
  const time = /^\d{10}$/.test(text) ? Number(text) * 1000 : /^\d{13}$/.test(text) ? Number(text) : Date.parse(text)
  if (Number.isFinite(time) && time > 0) return new Date(time).toISOString()
}
function hash(value: string) {
  return magnet('magnet:?xt=urn:btih:' + value)
}
function release(rule: Rule, read: Reader, context: Vars, url: string, cat: number[]) {
  const vars = { ...context }
  const row: Vars = {}
  for (const [key, f] of Object.entries(rule.search.fields)) {
    if (['seeders', 'leechers', 'size', 'date'].includes(key) && f.text && !f.text.includes('{{')) continue
    try {
      row[key] = vars['.Result.' + key] = extract(f, read, vars)
    } catch {
      row[key] = ''
    }
  }
  if (!row.title || row.title.length > 512) return
  const details = row.details === '/' || row.details === rule.base ? undefined : target(rule, row.details, url)
  const download = target(rule, row.download, url)
  const uri = magnet(row.magnet) || magnet(row.download) || hash(row.infohash)
  if (!download && !uri) return
  const category = rule.categories
    .filter((m) => row.category === m.id || (!!row.categorydesc && row.categorydesc === m.desc))
    .map((m) => m.code)
    .filter(Boolean)
  if (cat.length && !category.some((id) => accepts(cat, id))) return
  return {
    id: uri ?? download!,
    title: row.title,
    details,
    download,
    magnet: uri,
    category: [...new Set(category)],
    published: date(row.date),
    size: size(row.size),
    seeders: count(row.seeders),
    leechers: count(row.leechers),
  }
}
export type Release = NonNullable<ReturnType<typeof release>>
export async function searchSite(platform: string, q: string, cat: number[] = [], probe = false, account?: unknown) {
  const rule = site(platform)
  const jar = await session(rule, account)
  const { search } = rule
  const categories = [...new Set(rule.categories.filter((m) => cat.length && accepts(cat, m.code)).map((m) => m.id))]
  if (cat.length && !categories.length) return []
  const keywords = filter(q, search.keywordsfilters, rule.vars)
  const vars = {
    ...rule.vars,
    '.Keywords': keywords,
    '.Query.Keywords': q,
    '.Query.Q': q,
    '.Categories': categories.join(','),
    '.Today.Year': String(new Date().getUTCFullYear()),
  }
  const hits = new Map<string, Release>()
  const visited = new Set<string>()
  const encodeValue = (s: string) => encode(rule, s)
  for (const path of search.paths) {
    if (path.categories && cat.length && !path.categories.some((id) => categories.includes(id))) continue
    const url = target(rule, render(path.path, vars, encodeValue))
    if (!url) throw Error('Invalid search URL')
    const params = Object.entries({ ...search.inputs, ...path.inputs })
      .flatMap(([key, pattern]) => {
        const value = render(pattern, vars)
        if (key === '$raw')
          return [...new URLSearchParams(value)].map(([name, id]) => encodeURIComponent(name) + '=' + encodeValue(id))
        return value || search.allowEmptyInputs ? [encodeURIComponent(key) + '=' + encodeValue(value)] : []
      })
      .join('&')
    const post = render(path.method ?? 'get', vars) === 'post'
    const href = url + (!post && params ? (url.includes('?') ? '&' : '?') + params : '')
    const key = href + ' ' + params
    if (visited.has(key)) continue
    if (visited.size && rule.requestDelay)
      await new Promise((resolve) => setTimeout(resolve, rule.requestDelay! * 1000))
    visited.add(key)
    const page = await request(rule, href, post ? params : undefined, false, jar)
    const rows = readers(
      decode(rule, page.bytes),
      search.rows.selector,
      path.response?.type ?? 'html',
      vars,
      search.error?.map((e) => e.selector),
      !!search.rows.after,
    )
    for (const read of rows) {
      const hit = release(rule, read, vars, page.url, cat)
      if (
        !hit ||
        (search.rows.filters?.length &&
          !keywords
            .toLowerCase()
            .split(/\s+/)
            .every((s) => hit.title.toLowerCase().includes(s)))
      )
        continue
      if (jar) {
        if (!hit.download) continue
        const secrets = [...jar.values()]
        for (const value of [hit.download, hit.details]) {
          if (!value) continue
          const url = new URL(value)
          for (const [key, part] of url.searchParams)
            if (/key|auth|pass|token|secret|session|cookie/i.test(key)) secrets.push(part)
          secrets.push(...url.pathname.split('/').filter((v) => v.length >= 24))
        }
        if (secrets.some((v) => v.length >= 4 && (hit.title.includes(v) || hit.title.includes(encodeURIComponent(v)))))
          continue
        hit.id = await digest(hit.download)
        hit.details = undefined
        hit.magnet = undefined
      }
      hits.set(hit.id, hit)
      if (probe || hits.size >= 300) return [...hits.values()]
    }
  }
  return [...hits.values()]
}
export async function deliver(platform: string, value: string, account?: unknown) {
  const rule = site(platform)
  const jar = await session(rule, account)
  let url = value
  if (rule.download) {
    const page = await request(rule, url, undefined, false, jar)
    const [read] = readers(decode(rule, page.bytes), '', 'html', rule.vars)
    const { selectors, infohash } = rule.download
    url = ''
    if (infohash) url = hash(extract(infohash.hash, read, rule.vars)) ?? ''
    for (const selector of selectors ?? []) {
      const ref = extract(selector, read, rule.vars)
      const link = (!jar && magnet(ref)) || target(rule, ref, page.url)
      if (link) {
        url = link
        break
      }
    }
  }
  const uri = magnet(url)
  if (!jar && uri) return new Response(null, { status: 302, headers: { Location: uri } })
  const { bytes } = await request(rule, url, undefined, true, jar)
  validateTorrent(bytes)
  return new Response(bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      'Content-Type': 'application/x-bittorrent',
      'Content-Disposition': 'attachment; filename="download.torrent"',
    },
  })
}
