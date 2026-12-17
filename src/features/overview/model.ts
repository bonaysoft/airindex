import { type Health, health } from '@/features/indexers'
import type { Source } from '@/shared/api'
import { messages } from './messages'

export type Step = { id: 'indexer' | 'key' | 'client'; title: string; done: boolean; href: string }

export function steps(sources: Source[], keys: number): Step[] | null {
  const indexer = sources.some((s) => s.enabled)
  const key = keys > 0
  if (indexer && key) return null
  const t = messages().steps
  return [
    { id: 'indexer', title: t.indexer, done: indexer, href: '/?page=indexers' },
    { id: 'key', title: t.key, done: key, href: '/?page=clients' },
    { id: 'client', title: t.client, done: false, href: '/?page=clients' },
  ]
}

export function attention(sources: Source[], exits: string[]): { source: Source; health: Health }[] {
  return sources
    .map((source) => ({ source, health: health(source, exits) }))
    .filter(({ health }) => health.tone === 'warn' || health.tone === 'error')
}
