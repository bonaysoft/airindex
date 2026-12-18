import { type Category, category } from '../../../shared/catalog'
import type { Kind } from './model'

export const kinds = ['', 'music', 'public', 'private', 'telegram'] as const
export type KindFilter = (typeof kinds)[number]
const addKinds = ['public', 'private', 'music', 'telegram'] as const
export type AddState = { kind: Kind; category: Category | ''; query: string }
export type IndexersState = { kind: KindFilter; q: string; open: string | null; add: AddState | null }

export function readIndexersState(params: URLSearchParams): IndexersState {
  const kind = params.get('kind')
  const add = addKinds.find((k) => k === params.get('add'))
  const picked = category.safeParse(params.get('cat'))
  return {
    kind: kinds.find((k) => k === kind) ?? '',
    q: params.get('q')?.slice(0, 80) ?? '',
    open: params.get('id'),
    add: add
      ? { kind: add, category: picked.success ? picked.data : '', query: params.get('find')?.slice(0, 80) ?? '' }
      : null,
  }
}

export function writeState(next: Partial<IndexersState>) {
  const url = new URL(location.href)
  const add = next.add === undefined ? {} : { add: next.add?.kind, cat: next.add?.category, find: next.add?.query }
  for (const [key, value] of Object.entries({ kind: next.kind, q: next.q, id: next.open, ...add })) {
    if (next.add === null && key in add) url.searchParams.delete(key)
    else if (value === undefined) continue
    else if (value) url.searchParams.set(key, value)
    else url.searchParams.delete(key)
  }
  history.replaceState(history.state, '', url)
}
