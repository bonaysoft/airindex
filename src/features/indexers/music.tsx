import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, ChevronRight, Plus } from 'lucide-react'
import { type Definition, type Source, saveIndexer, sourcesQuery, testIndexer, updateIndexer } from '@/shared/api'
import { Button } from '@/shared/ui/button'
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
  return (
    <li className="grid gap-1 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-medium">{platform.name}</span>
        <Button
          variant={existing?.enabled ? 'ghost' : 'outline'}
          size="sm"
          disabled={activate.isPending}
          onClick={() => (existing?.enabled ? manage(existing) : activate.mutate())}
        >
          {activate.isPending ? '启用中…' : existing?.enabled ? '已启用' : existing ? '重新启用' : '启用'}
          {existing?.enabled && <ChevronRight aria-hidden />}
        </Button>
      </div>
      {activate.error && (
        <p role="alert" className="text-destructive text-xs">
          {activate.error.message}
        </p>
      )}
    </li>
  )
}

const groups = [
  { kind: 'public', title: '公开音乐源' },
  { kind: 'sync', title: 'CookieCloud 同步' },
  { kind: 'manual', title: '手动添加账号' },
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
  if (!rows.length) return <p className="text-muted-foreground py-6 text-center">没有匹配的平台或账号</p>
  return (
    <div className="grid gap-5">
      {groups.map(({ kind, title }) => {
        const browser = kind === 'sync'
        const group = rows.filter((row) => row.kind === kind)
        if (!group.length) return null
        return (
          <section key={title} className="grid gap-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-medium">{title}</h3>
              {browser && (
                <Button
                  variant="link"
                  size="sm"
                  nativeButton={false}
                  render={<a href="/?page=settings" target="_blank" rel="noreferrer" />}
                >
                  {synced ? '同步设置' : '配置 CookieCloud'}
                  <ArrowUpRight aria-hidden />
                </Button>
              )}
            </div>
            {browser && (
              <p className="text-muted-foreground text-xs">
                {synced
                  ? '在已配置扩展的浏览器登录，账号同步后会自动出现。'
                  : '先在设置中配置 CookieCloud，浏览器中已登录的账号会自动同步。'}
              </p>
            )}
            {kind === 'public' && (
              <p className="text-muted-foreground text-xs">
                无需登录，每个平台只需启用一次。可下载内容以曲目实际权限为准。
              </p>
            )}
            <ul className="divide-y">
              {group.map(({ d, accounts }) => {
                if (kind === 'public') return <PublicMusic key={d.id} platform={d} saved={accounts} manage={manage} />
                const labels = credentialFields(d.fields)
                  .map((f) => f.label)
                  .join('、')
                const count = accounts.filter((s) => s.connected).length
                return (
                  <li key={d.id} className="grid gap-1 py-2.5">
                    <div className="flex min-h-7 items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{d.name}</p>
                        <p className="text-muted-foreground text-xs">
                          {browser ? (count ? '已同步 ' + count + ' 个账号' : '等待同步') : labels || '无需登录'}
                        </p>
                      </div>
                      {browser ? (
                        d.signIn && (
                          <Button
                            nativeButton={false}
                            render={<a href={d.signIn} target="_blank" rel="noreferrer" />}
                            size="sm"
                            variant="ghost"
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
                    {accounts.map((s) => (
                      <button
                        type="button"
                        key={s.id}
                        onClick={() => manage(s)}
                        className="bg-muted/50 hover:bg-muted flex min-w-0 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs"
                      >
                        <span className="min-w-0 flex-1 truncate">
                          {s.account && s.account !== s.name ? s.name + ' · ' + s.account : s.name}
                        </span>
                        <span className="text-muted-foreground">
                          {exitLabel(s.exit)} · {!s.enabled ? '已停用' : browser && !s.connected ? '待登录' : '已启用'}
                        </span>
                        <ChevronRight className="text-muted-foreground size-4" aria-hidden />
                      </button>
                    ))}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
