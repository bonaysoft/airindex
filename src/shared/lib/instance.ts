import type { Source } from '@/shared/api'

export function instanceLabel(source: Pick<Source, 'name' | 'platform' | 'account' | 'exit'>) {
  const account = source.platform.startsWith('bt:') ? undefined : source.account
  return [source.name, account, source.exit === 'direct' ? '' : source.exit].filter(Boolean).join(' · ')
}
