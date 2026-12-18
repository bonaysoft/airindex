export type ShareDetails = {
  shareName?: string
  size?: number
  files?: number
  shareKind?: 'file' | 'folder' | 'collection'
  expiresAt?: string
}

export function count(value: unknown) {
  const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : undefined
}
export function name(value: unknown) {
  if (typeof value !== 'string') return
  return (
    value
      .replace(/[\p{Cc}\uFFFE\uFFFF]/gu, ' ')
      .trim()
      .slice(0, 1024) || undefined
  )
}
export function expires(value: unknown) {
  const n = count(value)
  const ms =
    n !== undefined
      ? n < 1e11
        ? n * 1000
        : n
      : typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value)
        ? Date.parse(value)
        : NaN
  if (ms > 0 && ms <= 8640000000000000) return new Date(ms).toISOString()
}

export function summarize(
  entries: { name?: unknown; size?: unknown; folder?: boolean }[],
  total: unknown,
  details: ShareDetails = {},
): ShareDetails {
  const result = { ...details }
  const n = count(total)
  if (n && n > 1) result.shareKind ??= 'collection'
  if (!n || n !== entries.length) return result
  if (n === 1) {
    result.shareName ??= name(entries[0].name)
    if (entries[0].folder !== undefined) result.shareKind ??= entries[0].folder ? 'folder' : 'file'
  }
  if (entries.every((entry) => entry.folder === false)) {
    result.files ??= n
    const bytes = entries.reduce((sum, item) => sum + (count(item.size) ?? NaN), 0)
    result.size ??= count(bytes)
  }
  return result
}
