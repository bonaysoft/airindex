import { type Health, health } from '@/features/indexers'
import type { Source } from '@/shared/api'

export type Step = { id: 'indexer' | 'key' | 'client'; title: string; done: boolean; href: string }

export function steps(sources: Source[], keys: number): Step[] | null {
  const indexer = sources.some((s) => s.enabled)
  const key = keys > 0
  if (indexer && key) return null
  return [
    { id: 'indexer', title: '添加并启用一个索引器', done: indexer, href: '/?page=indexers' },
    { id: 'key', title: '为媒体客户端创建访问密钥', done: key, href: '/?page=clients' },
    { id: 'client', title: '把地址和密钥填进客户端', done: false, href: '/?page=clients' },
  ]
}

export function attention(sources: Source[], exits: string[]): { source: Source; health: Health }[] {
  return sources
    .map((source) => ({ source, health: health(source, exits) }))
    .filter(({ health }) => health.tone === 'warn' || health.tone === 'error')
}
