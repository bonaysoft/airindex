import { load } from 'cheerio/slim'
import iconv from 'iconv-lite'
import { filter } from '../../cardigann/fields'
import { TrackerLoginError } from '../../cardigann/transport'
import type { Adapter, Context, Hit, Page } from '../types'
import { groups } from './categories'

export const latin = 'iso-8859-1'
export function encoded(q: string, encoding = latin) {
  return Array.from(iconv.encode(q, encoding), (b) => `%${b.toString(16).padStart(2, '0')}`).join('')
}

export function site(
  id: keyof typeof groups,
  name: string,
  host: string,
  search: (ctx: Context, ids: string[], category: (id: string) => number[]) => Promise<Hit[]>,
  options: Partial<Pick<Adapter, 'access' | 'encoding' | 'resolve' | 'fields'>> = {},
): Adapter {
  const categories = Object.keys(groups[id]).map(Number)
  const byId = new Map<string, number[]>()
  for (const [code, raw] of Object.entries(groups[id]))
    for (const item of raw.split(' ')) byId.set(item, [...(byId.get(item) ?? []), Number(code)])
  return {
    id,
    name,
    base: `https://${host}/`,
    access: 'private',
    fields: ['cookie'],
    categories,
    ...options,
    async search(ctx) {
      const ids: string[] = []
      if (ctx.cat.length)
        for (const [key, codes] of byId) {
          if (codes.some((code) => ctx.cat.includes(code) || ctx.cat.includes(Math.floor(code / 1000) * 1000)))
            ids.push(key)
        }
      if (ctx.cat.length && !ids.length) return []
      return (await search(ctx, ids, (key) => byId.get(key) ?? [])).filter((hit) => hit.title && hit.download)
    },
  }
}
export function html(page: Page) {
  const $ = load(page.text)
  if (
    /\/(?:login|takelogin)(?:\.php)?$/i.test(new URL(page.url).pathname) ||
    ($('form input[type=password]').length && !$('a[href*="logout"]').length)
  )
    throw new TrackerLoginError()
  return $
}
export function num(raw: string) {
  const n = raw.replaceAll(',', '').match(/\d+/)?.[0]
  return n ? Number(n) : undefined
}
export function size(raw: string) {
  const match = raw
    .replace(/[КМГТПБ]/gi, (c) => 'KMGTPB'['КМГТПБ'.indexOf(c.toUpperCase())])
    .match(/([\d,.]+)\s*([kmgtp]?)i?b?/i)
  if (!match) return
  const n = Number(match[1].replace(/,(?=\d{3}\b)/g, '').replace(',', '.'))
  const bytes = Math.round(n * 1024 ** ' kmgtp'.indexOf(match[2].toLowerCase()))
  return Number.isSafeInteger(bytes) ? bytes : undefined
}
export function date(value?: string | number) {
  const text = String(value ?? '')
    .trim()
    .replace(/^(\d{4}-\d\d-\d\d)(\d\d:)/, '$1 $2')
    .replace(/^(\d\d)-(\d\d)-(\d{4})\b/, '$3-$2-$1')
    .replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d(?::\d\d)?)$/, '$1T$2Z')
  if (!text) return
  if (/^\d{4}-\d\d-\d\d \d\d:\d\d [AP]M$/i.test(text))
    return filter(text.toUpperCase(), [{ name: 'dateparse', args: 'yyyy-MM-dd hh:mm tt' }], {}) || undefined
  if (/today|yesterday|ago|\d\s*(?:hours?|minutes?|days?)\b/i.test(text))
    return filter(text, [{ name: 'timeago' }], {}) || undefined
  const ms = /^\d{10}$/.test(text) ? Number(text) * 1000 : Date.parse(text)
  if (ms > 0 && Number.isFinite(ms)) return new Date(ms).toISOString()
}
export function rows(
  $: ReturnType<typeof load>,
  selector: string,
  read: (row: ReturnType<typeof select>) => Hit | undefined,
) {
  return $(selector)
    .toArray()
    .flatMap((node) => read(select($(node))) ?? [])
}
type Row = ReturnType<ReturnType<typeof load>>
function select(row: Row) {
  const find = (selector: string) => row.find(selector).first()
  const text = (selector: string) => find(selector).text().trim()
  const link = (selector: string) => find(selector).attr('href')
  const cell = (index: number) => row.children('td').eq(index - 1)
  const field = (index: number) => cell(index).text().trim()
  const param = (selector: string, key: string) => new URLSearchParams(link(selector)?.split('?')[1]).get(key) ?? ''
  const stats = (bytes: number, grabs: number, seeders: number, leechers: number) => ({
    size: size(field(bytes)),
    grabs: num(field(grabs)),
    seeders: num(field(seeders)),
    leechers: num(field(leechers)),
  })
  return { row, find, text, link, cell, field, param, stats }
}
