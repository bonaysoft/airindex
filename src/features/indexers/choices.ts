import { type Definition, type Source, saveIndexer, testIndexer, updateIndexer } from '@/shared/api'
import { trackerKey } from '../../../shared/tracker'
import type { Row } from './rows'

const recommended = new Map([
  ['knaben', ['综合', 'Ubuntu']],
  ['torrentscsv', ['综合', 'Ubuntu']],
  ['internetarchive', ['公共档案', 'Big Buck Bunny']],
  ['linuxtracker', ['系统镜像', 'Ubuntu']],
  ['nyaasi', ['动漫', 'One Piece']],
  ['dmhy', ['动漫 · 动漫花园', '柯南']],
  ['subsplease', ['动漫', 'One Piece']],
  ['yts', ['电影', 'Matrix']],
  ['therarbg', ['综合', 'Matrix']],
  ['0magnet', ['综合', 'Matrix']],
  ['nekobt', ['动漫', 'One Piece']],
  ['aniRena', ['动漫', 'One Piece']],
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
    const note = rec?.[0] ?? row.note
    const rank = rec ? order.indexOf(key) : order.length + row.rank
    result.push({
      ...row,
      key,
      note,
      saved: existing,
      rank,
      recommended: !!rec,
      search: [row.search, note, ...existing.flatMap((s) => [s.name, s.account])].join(' '),
      quick: quick && { ...quick, probe: quick.probe ?? rec?.[1] ?? 'Ubuntu' },
    })
  }
  return result
}
export function selectable(item: Choice) {
  return !!item.quick && !item.saved.some((s) => s.enabled) && item.saved.length <= 1
}
export async function enable(item: Choice) {
  if (!selectable(item) || !item.quick) throw Error('站点状态已改变，请刷新。')
  const [existing] = item.saved
  if (existing) return updateIndexer(existing.id, existing.name, true)
  const { id: platform, name, probe } = item.quick
  const { token } = await testIndexer({ platform, name, exit: 'direct', probe })
  return saveIndexer(token)
}
export async function enableBatch(items: Choice[], report: (key: string, error?: string) => void) {
  const queue = [...items]
  async function next() {
    for (let item = queue.shift(); item; item = queue.shift()) {
      try {
        await enable(item)
        report(item.key)
      } catch (error) {
        report(item.key, error instanceof Error ? error.message : '启用失败')
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(items.length, 3) }, next))
}
