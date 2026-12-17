import { load } from 'cheerio/slim'
import dayjs from 'dayjs'
import custom from 'dayjs/plugin/customParseFormat'
import utc from 'dayjs/plugin/utc'
import type { Field, Filters } from './rules'
import { regex, render, unwrapGroup, type Vars } from './templates'

dayjs.extend(custom)
dayjs.extend(utc)

const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

function relativeDate(value: string) {
  const now = dayjs.utc()
  let date = now
  const shortUnits: Record<string, string> = { sec: 'second', min: 'minute', hr: 'hour' }
  for (const m of value.matchAll(/(\d+)\s*(second|sec|minute|min|hour|hr|day|week|month|year)s?\b/gi)) {
    const unit = m[2].toLowerCase()
    date = date.subtract(+m[1], (shortUnits[unit] ?? unit) as dayjs.ManipulateType)
  }
  if (date !== now || /^(?:just )?now\b/i.test(value)) return date.toISOString()
  const day = /\b(today|yesterday|[a-z]+day)\b/i.exec(value)?.[1].toLowerCase()
  const weekday = weekdays.indexOf(day ?? '')
  if (day === 'yesterday') date = date.subtract(1, 'day')
  else if (weekday >= 0) date = date.subtract((date.day() - weekday + 7) % 7, 'day')
  else if (day !== 'today') return ''
  const clock = /\b([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?\s*(am|pm)?/i.exec(value)
  if (clock) {
    const hour = clock[4] ? (+clock[1] % 12) + (clock[4].toLowerCase() === 'pm' ? 12 : 0) : +clock[1]
    date = date
      .startOf('day')
      .hour(hour)
      .minute(+clock[2])
      .second(Number(clock[3] ?? 0))
    if (weekday >= 0 && date.isAfter(now)) date = date.subtract(1, 'week')
  }
  return date.toISOString()
}

export function filter(value: string, filters: Filters, vars: Vars) {
  for (const f of filters) {
    const [a, b] = (Array.isArray(f.args) ? f.args : [f.args ?? '']).map((v) => render(v, vars))
    switch (f.name) {
      case 'trim':
        value = value.trim()
        if (a) {
          let start = 0
          let end = value.length
          while (start < end && a.includes(value[start])) start++
          while (end > start && a.includes(value[end - 1])) end--
          value = value.slice(start, end)
        }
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
      case 'unwrapgroup':
        value = unwrapGroup(value)
        break
      case 're_replace':
        value = value.replace(
          regex(a),
          b.replaceAll('$0', () => '$&'),
        )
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
        value = new TextDecoder().decode(Uint8Array.from(atob(value), (c) => c.charCodeAt(0)))
        break
      case 'htmldecode':
        value = load(value.replaceAll('<', '&lt;')).root().text()
        break
      case 'validate': {
        const allowed = new Set(a.toLowerCase().split(/,\s*/))
        value = value
          .split(/,\s*/)
          .filter((part) => allowed.has(part.trim().toLowerCase()))
          .join(', ')
        break
      }
      case 'urldecode':
        value = decodeURIComponent(value.replaceAll('+', ' '))
        break
      case 'urlencode':
        value = encodeURIComponent(value)
        break
      case 'validfilename':
        value = value.replace(/[\\/:*?"<>|]/g, '')
        break
      case 'timeparse':
      case 'dateparse': {
        const fmt = a
          .replace(/^dddd?,?\s*/, '')
          .replace(/yyyy|yy|dd|d|zzz|tt/g, (v) => (v === 'zzz' ? 'Z' : v === 'tt' ? 'A' : v.toUpperCase()))
        const input = /^ddd/.test(a) ? value.replace(/^\S+,?\s*/, '') : value.trim()
        const offset = f.name === 'timeparse' && /([+-])(\d\d):?(\d\d)$/.exec(input)
        const minutes = offset ? (offset[1] === '-' ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3])) : 0
        const date =
          f.name === 'timeparse'
            ? dayjs.utc(dayjs.utc().add(minutes, 'minute').format('YYYY-MM-DD ') + input, `YYYY-MM-DD ${fmt}`)
            : dayjs.utc(input, fmt)
        value = date.isValid() ? date.toISOString() : ''
        break
      }
      case 'timeago':
      case 'fuzzytime':
        value = relativeDate(value)
        break
      default:
        throw Error('Unsupported filter')
    }
    if (value.length > 8192) return ''
    if (!value) break
  }
  return value.trim()
}
export type Reader = ((f: Field, vars?: Vars) => string) & { date?: string }

function lookup(row: unknown, path: string) {
  let v = row
  if (path === '$' || !path) return v
  for (const key of path
    .replace(/\[(\d+)\]/g, '.$1')
    .replace(/^\$\./, '')
    .split('.')) {
    if (!v || typeof v !== 'object' || !Object.hasOwn(v, key)) return
    v = (v as Record<string, unknown>)[key]
  }
  return v
}

function scalar(value: unknown): string {
  if (Array.isArray(value)) return value.map(scalar).filter(Boolean).join(', ')
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  return typeof value === 'number' || typeof value === 'string' ? String(value) : ''
}

function jsonSelector(query: string) {
  const [path] = query.split(':', 1)
  let rest = query.slice(path.length)
  const predicates: ((value: unknown) => boolean)[] = []
  while (rest) {
    const match = /^:(?:(has|not)\(([\w.]*):)?contains\(([^)]*)\)/.exec(rest)
    if (!match || (match[1] && rest[match[0].length] !== ')')) throw Error('Invalid JSON selector')
    const [, op, key, raw] = match
    const term = raw.replace(/^"(.*)"$/, '$1')
    predicates.push((value) => scalar(lookup(value, key ?? '')).includes(term) !== (op === 'not'))
    rest = rest.slice(match[0].length + (op ? 1 : 0))
  }
  return { path, matches: (value: unknown) => predicates.every((test) => test(value)) }
}

function jsonReader(row: unknown, parent: unknown, vars: Vars): Reader {
  return (field, context = vars) => {
    const { path, matches } = jsonSelector(render(field.selector ?? '$', context))
    const raw = path.startsWith('..') ? lookup(parent, path.slice(2)) : lookup(row, path)
    if (!matches(raw)) return ''
    const value = scalar(raw)
    if (!field.case) return value
    const key = typeof raw === 'boolean' && Object.hasOwn(field.case, String(raw)) ? String(raw) : value
    const entry = Object.hasOwn(field.case, key) ? field.case[key] : field.case['*']
    return render(entry ?? '', context)
  }
}

export function readers(
  body: string,
  selector: string,
  format: string,
  vars: Vars,
  errors: string[] = [],
  after: boolean | number = false,
  rowAttribute?: string,
  multiple = false,
  missingAttributeEqualsNoResults = false,
  dateheaders?: Field,
  countSelector?: string,
): Reader[] {
  if (format === 'json') {
    const query = render(selector, vars)
    const root = JSON.parse(body)
    if (errors.some((s) => lookup(root, render(s, vars)))) throw Error('Tracker error')
    if (countSelector) {
      const count = lookup(root, render(countSelector, vars))
      if (count === 0 || count === '0') return []
    }
    const { path, matches } = jsonSelector(query)
    const rows = lookup(root, path)
    if (rows == null && missingAttributeEqualsNoResults) return []
    if (!Array.isArray(rows)) throw Error('Missing rows')
    const result: Reader[] = []
    for (const parent of rows) {
      if (!matches(parent)) continue
      const value = rowAttribute ? lookup(parent, rowAttribute) : parent
      if (value == null && missingAttributeEqualsNoResults) continue
      if (value == null || (multiple && !Array.isArray(value))) throw Error('Missing row attribute')
      for (const row of multiple ? (value as unknown[]) : [value]) {
        result.push(jsonReader(row, parent, vars))
        if (result.length === 150) return result
      }
    }
    return result
  }
  const $ = load(body, { xmlMode: format === 'xml' })
  function css(pattern: string, context: Vars) {
    const q = render(pattern, context)
    return format === 'html' && q.includes(' > tbody > ') ? `${q}, ${q.replaceAll(' > tbody > ', ' > ')}` : q
  }
  if (errors.some((s) => $(css(s, vars)).length)) throw Error('Tracker error')
  const rows = selector ? $(css(selector, vars)) : $.root()
  return rows
    .slice(0, 150)
    .toArray()
    .map((row) => {
      const base = $(row)
      const group = after ? base.add(base.nextAll().slice(0, Number(after))) : base
      const read: Reader = (field, context = vars) => {
        const query = field.selector ? css(field.selector, context) : ''
        const selected = query.startsWith(':root ') ? $(query.slice(6)) : query ? group.find(query) : group
        if (field.case) {
          for (const [condition, result] of Object.entries(field.case)) {
            if (condition === '*') continue
            const q = css(condition, context)
            if (selected.is(q) || selected.find(q).length) return render(result, context)
          }
          return render(field.case['*'] ?? '', context)
        }
        const item = selected.first()
        if (field.attribute) return item.attr(render(field.attribute, context)) ?? ''
        if (field.remove) {
          const copy = item.clone()
          copy.find(css(field.remove, context)).remove()
          return copy.text()
        }
        return item.text()
      }
      if (dateheaders?.selector) {
        const q = css(dateheaders.selector, vars)
        for (const previous of base.prevAll().toArray()) {
          const sibling = $(previous)
          const header = sibling.is(q) ? sibling : sibling.find(q).first()
          if (!header.length) continue
          read.date = extract(dateheaders, () => header.text(), vars)
          break
        }
      }
      return read
    })
}

export function extract(field: Field, read: Reader, vars: Vars) {
  const value = (field.text !== undefined ? render(field.text, vars) : read(field, vars)).trim()
  if (value.length > 4096) return ''
  const fallback = () => render(field.default ?? '', vars).trim()
  const input = value || fallback()
  if (!input) return ''
  return filter(input, field.filters, vars) || fallback()
}
