import { type Definition, type Source, saveIndexer, testIndexer, updateIndexer } from '@/shared/api'
import { trackerKey } from '../../../shared/tracker'
import { messages } from './messages'
import type { Row } from './rows'

const recommended = new Map([
  ['knaben', 'Ubuntu'],
  ['torrentscsv', 'Ubuntu'],
  ['internetarchive', 'Big Buck Bunny'],
  ['linuxtracker', 'Ubuntu'],
  ['nyaasi', 'One Piece'],
  ['dmhy', '柯南'],
  ['subsplease', 'One Piece'],
  ['yts', 'Matrix'],
  ['therarbg', 'Matrix'],
  ['0magnet', 'Matrix'],
  ['nekobt', 'One Piece'],
  ['aniRena', 'One Piece'],
])
const order = [...recommended.keys()]
export type Choice = Row & { saved: Source[]; rank: number; recommended: boolean; quick?: Definition }
export function choices(rows: Row[], sources: Source[]): Choice[] {
  const saved = new Map<string, Source[]>()
  for (const source of sources) {
    const key = trackerKey(source.platform)
    saved.set(key, [...(saved.get(key) ?? []), source])
  }
  const seen = new Set<string>()
  const result: Choice[] = []
  for (const row of rows) {
    const key = trackerKey(row.key)
    if (seen.has(key)) continue
    seen.add(key)
    const existing = saved.get(key) ?? []
    const d = row.action.type === 'add' ? row.action.definition : undefined
    const quick = row.kind === 'public' && d && !d.required && !d.route && !d.action ? d : undefined
    const rec = quick && recommended.get(key)
    const rank = rec ? order.indexOf(key) : order.length + row.rank
    result.push({
      ...row,
      key,
      saved: existing,
      rank,
      recommended: !!rec,
      search: [row.search, ...existing.flatMap((s) => s.account ?? [])].join(' '),
      quick: quick && { ...quick, probe: quick.probe ?? rec ?? 'Ubuntu' },
    })
  }
  return result
}
export function selectable(item: Choice) {
  return !!item.quick && !item.saved.some((s) => s.enabled) && item.saved.length <= 1
}
export async function enable(item: Choice) {
  if (!selectable(item) || !item.quick) throw Error(messages().choices.changed)
  const [existing] = item.saved
  if (existing) return updateIndexer(existing.id, true)
  const { id: platform, probe } = item.quick
  const { token } = await testIndexer({ platform, exit: 'direct', probe })
  return saveIndexer(token)
}
export async function enableBatch(items: Choice[], report: (key: string, error?: string) => void) {
  return runBatch(items, enable, (item, ...error) => report(item.key, ...error))
}

export async function runBatch<T>(
  items: T[],
  apply: (item: T) => Promise<Source>,
  report: (item: T, error?: string) => void,
) {
  const queue = [...items]
  async function next() {
    for (let item = queue.shift(); item; item = queue.shift()) {
      try {
        await apply(item)
        report(item)
      } catch (error) {
        report(item, error instanceof Error ? error.message : messages().choices.failed)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(items.length, 3) }, next))
}
