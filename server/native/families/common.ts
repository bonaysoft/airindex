import type { Page } from '../types'

export function json(page: Page) {
  try {
    return JSON.parse(page.text) as unknown
  } catch {
    throw Error('Expected JSON from tracker. Check your credentials.')
  }
}

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Unexpected tracker response')
  return value as Record<string, unknown>
}

export function rows(value: unknown) {
  if (!Array.isArray(value)) throw Error('Expected a list from tracker')
  return value.map(record)
}

export function required(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) throw Error('Missing required tracker field')
  return value.trim()
}

export function number(value: unknown) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return
  const n = Number(value)
  if (Number.isFinite(n) && n >= 0) return n
}

export function torrentId(value: unknown) {
  const id = String(value)
  if (!/^\d+$/.test(id)) throw Error('Invalid torrent ID')
  return id
}

export function date(value: unknown) {
  if (!value) return
  const raw = String(value)
  const time = /^\d+$/.test(raw)
    ? Number(raw) * 1000
    : Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(raw) ? `${raw.replace(' ', 'T')}Z` : raw)
  if (Number.isFinite(new Date(time).getTime())) return new Date(time).toISOString()
}
