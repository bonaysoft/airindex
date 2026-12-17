import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, Check, ChevronRight, Plus, Search, UserRound } from 'lucide-react'
import { type Definition, type Source, saveIndexer, sourcesQuery, testIndexer, updateIndexer } from '@/shared/api'
import { cn } from '@/shared/lib/utils'
import { Button } from '@/shared/ui/button'
import { Monogram, RowText, Section, SyncNotice } from './directory'
import { credentialFields, exitLabel } from './model'

function PublicMusic({
  platform,
  saved,
  manage,
}: {
  platform: Definition
  saved: Source[]
  manage: (source: Source) => void
}) {
  const cache = useQueryClient()
  const existing = saved.find((s) => s.enabled) ?? saved[0]
  const activate = useMutation({
    mutationFn: async () => {
      if (existing) return updateIndexer(existing.id, existing.name, true)
      const { token } = await testIndexer({ platform: platform.id, name: platform.name, exit: 'direct' })
      return saveIndexer(token)
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: sourcesQuery.queryKey })
      void cache.invalidateQueries({ queryKey: ['tracks'] })
    },
  })
  const on = !!existing?.enabled
  return (
    <li className="flex min-h-14 min-w-0 items-center gap-3 rounded-lg px-3 py-2">
      <Monogram name={platform.name} enabled={on} />
      <RowText
        name={platform.name}
        note={activate.error ? activate.error.message : existing && !on ? '已停用' : undefined}
        tone={activate.error ? 'error' : undefined}
      />
      {on ? (
        <Button variant="ghost" size="sm" className="text-success" onClick={() => manage(existing)}>
          <Check aria-hidden />
          已启用
          <ChevronRight className="text-muted-foreground" aria-hidden />
        </Button>
      ) : (
        <Button variant="outline" size="sm" disabled={activate.isPending} onClick={() => activate.mutate()}>
          {activate.isPending ? '启用中…' : existing ? '重新启用' : '启用'}
        </Button>
      )}
    </li>
  )
}

function AccountRow({ source, browser, manage }: { source: Source; browser: boolean; manage: () => void }) {
  const state = !source.enabled ? '已停用' : browser && !source.connected ? '待登录' : '已启用'
  return (
    <li>
      <button
        type="button"
        onClick={manage}
        className="hover:bg-muted flex w-full min-w-0 items-center gap-2 rounded-md py-1.5 pr-2 pl-3 text-left text-xs transition-colors"
      >
        <UserRound className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">
          {source.account && source.account !== source.name ? source.name + ' · ' + source.account : source.name}
        </span>
        <span className="text-muted-foreground flex shrink-0 items-center gap-1.5">
          {exitLabel(source.exit)}
          <i
            className={cn(
              'size-1.5 rounded-full',
              state === '已启用' ? 'bg-success' : state === '待登录' ? 'bg-warning' : 'bg-muted-foreground/50',
            )}
            aria-hidden
          />
          {state}
        </span>
        <ChevronRight className="text-muted-foreground size-3.5" aria-hidden />
      </button>
    </li>
  )
}

const groups = [
  { kind: 'public', title: '公开音乐源', hint: '无需登录，每个平台只需启用一次。可下载内容以曲目实际权限为准。' },
  { kind: 'sync', title: '浏览器同步', hint: undefined },
  { kind: 'manual', title: '开发者凭据', hint: '填写平台提供的密钥后测试保存，一个平台可以添加多个。' },
] as const

type Props = {
  platforms: Definition[]
  sources: Source[]
  query: string
  synced: boolean
  manage: (source: Source) => void
  add: (definition: Definition) => void
}
export function MusicDirectory({ platforms, sources, query, synced, manage, add }: Props) {
  const needle = query.trim().toLowerCase()
  const rows = platforms
    .map((d) => ({
      d,
      kind: d.browserSync ? 'sync' : d.importable ? 'manual' : 'public',
      accounts: sources.filter((s) => s.platform === d.id),
    }))
    .filter(({ d, accounts }) =>
      [d.name, d.id, ...accounts.flatMap((s) => [s.name, s.account])].some((name) =>
        name?.toLowerCase().includes(needle),
      ),
    )
  if (!rows.length)
    return (
      <div className="text-muted-foreground grid place-items-center gap-1 py-16 text-center">
        <Search className="size-5 opacity-60" aria-hidden />
        <p>没有匹配的平台或账号</p>
      </div>
    )
  return (
    <div>
      {groups.map(({ kind, title, hint }) => {
        const browser = kind === 'sync'
        const group = rows.filter((row) => row.kind === kind)
        if (!group.length) return null
        return (
          <Section key={kind} title={title} count={group.length} hint={browser ? <SyncNotice synced={synced} /> : hint}>
            <ul className="grid gap-0.5">
              {group.map(({ d, accounts }) => {
                if (kind === 'public') return <PublicMusic key={d.id} platform={d} saved={accounts} manage={manage} />
                const labels = credentialFields(d.fields)
                  .map((f) => f.label)
                  .join('、')
                const count = accounts.filter((s) => s.connected).length
                return (
                  <li key={d.id} className="min-w-0 rounded-lg">
                    <div className="flex min-h-14 min-w-0 items-center gap-3 px-3 py-2">
                      <Monogram name={d.name} enabled={accounts.some((s) => s.enabled)} />
                      <RowText
                        name={d.name}
                        note={browser ? (count ? '已同步 ' + count + ' 个账号' : '等待同步') : labels || '无需登录'}
                      />
                      {browser ? (
                        d.signIn && (
                          <Button
                            nativeButton={false}
                            render={<a href={d.signIn} target="_blank" rel="noreferrer" />}
                            size="sm"
                            variant="outline"
                          >
                            去登录
                            <ArrowUpRight aria-hidden />
                          </Button>
                        )
                      ) : (
                        <Button variant="outline" size="sm" onClick={() => add(d)} aria-label={'手动添加 ' + d.name}>
                          <Plus aria-hidden />
                          添加账号
                        </Button>
                      )}
                    </div>
                    {accounts.length > 0 && (
                      <ul className="mb-2 ml-[1.375rem] grid gap-0.5 border-l pl-3.5">
                        {accounts.map((s) => (
                          <AccountRow key={s.id} source={s} browser={browser} manage={() => manage(s)} />
                        ))}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          </Section>
        )
      })}
    </div>
  )
}
