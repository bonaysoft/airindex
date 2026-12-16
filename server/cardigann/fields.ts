import { load } from 'cheerio/slim'
import dayjs from 'dayjs'
import custom from 'dayjs/plugin/customParseFormat'
import utc from 'dayjs/plugin/utc'
import { type Field, type Filters, regex, render, type Vars } from './rules'

dayjs.extend(custom)
dayjs.extend(utc)

export function filter(value: string, filters: Filters, vars: Vars) {
  for (const f of filters) {
    const [a, b] = (Array.isArray(f.args) ? f.args : [f.args ?? '']).map((v) => render(v, vars))
    switch (f.name) {
      case 'trim':
        value = value.trim()
        if (a) value = value.replace(regex('^[' + a + ']+|[' + a + ']+$'), '')
        break
      case 'tolower':
        value = value.toLowerCase()
        break
      case 'toupper':
        value = value.toUpperCase()
        break
      case 'diacritics':
        value = value.normalize('NFD').replace(/\p{M}/gu, '')
        break
      case 'append':
        value += a
        break
      case 'prepend':
        value = a + value
        break
      case 'split':
        value = value.split(a).at(Number(b)) ?? ''
        break
      case 'replace':
        value = value.replaceAll(a, () => b)
        break
      case 're_replace':
        value = value.replace(regex(a), b)
        break
      case 'regexp': {
        const m = regex(a).exec(value)
        value = m?.[1] ?? m?.[0] ?? ''
        break
      }
      case 'querystring':
        value = new URL(value, 'https://example.org').searchParams.get(a) ?? ''
        break
      case 'base64decode':
        value = atob(value)
        break
      case 'urldecode':
        value = decodeURIComponent(value)
        break
      case 'urlencode':
        value = encodeURIComponent(value)
        break
      case 'validfilename':
        value = value.replace(/[\\/:*?"<>|]/g, '')
        break
      case 'dateparse': {
        const fmt = a.replace(/yyyy|yy|dd|d|zzz|tt/g, (v) => (v === 'zzz' ? 'Z' : v === 'tt' ? 'A' : v.toUpperCase()))
        const date = dayjs.utc(value, fmt)
        value = date.isValid() ? date.toISOString() : ''
        break
      }
      case 'timeago':
      case 'fuzzytime': {
        const m = /(\d+)\s*(second|minute|hour|day|week|month|year)s?\b/i.exec(value)
        value = m
          ? dayjs
              .utc()
              .subtract(+m[1], m[2].toLowerCase() as dayjs.ManipulateType)
              .toISOString()
          : ''
        break
      }
    }
    if (value.length > 8192) return ''
    if (!value) break
  }
  return value.trim()
}
export type Reader = (f: Field) => string
function lookup(row: unknown, path: string) {
  let v = row
  if (path === '$') return v
  for (const key of path.split('.')) {
    if (!v || typeof v !== 'object' || !Object.hasOwn(v, key)) return
    v = (v as Record<string, unknown>)[key]
  }
  return v
}
export function readers(
  body: string,
  selector: string,
  format: string,
  vars: Vars,
  errors: string[] = [],
  after = false,
): Reader[] {
  if (format === 'json') {
    const rows = lookup(JSON.parse(body), selector)
    if (!Array.isArray(rows)) throw Error('Missing rows')
    return rows.slice(0, 150).map((row) => (f) => {
      const value = lookup(row, f.selector ?? '')
      return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
    })
  }
  const $ = load(body, { xmlMode: format === 'xml' })
  if (errors.some((s) => $(s).length)) throw Error('Tracker error')
  const query = render(selector, vars)
  const rows = selector
    ? $(
        format === 'html' && query.includes(' > tbody > ')
          ? query + ', ' + query.replaceAll(' > tbody > ', ' > ')
          : query,
      )
    : $.root()
  return rows
    .slice(0, 150)
    .toArray()
    .map((row) => (f) => {
      const item = (after ? $(row).add($(row).next()) : $(row)).find(render(f.selector ?? '', vars)).first()
      if (f.attribute) return item.attr(f.attribute) ?? ''
      if (f.remove) {
        const copy = item.clone()
        copy.find(f.remove).remove()
        return copy.text()
      }
      return item.text()
    })
}
export function extract(field: Field, read: Reader, vars: Vars) {
  const value = (field.text !== undefined ? render(field.text, vars) : read(field)).trim()
  if (!value || value.length > 4096) return ''
  return filter(value, field.filters, vars)
}
