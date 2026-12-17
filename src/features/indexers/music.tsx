import { ArrowUpRight, ChevronRight, Plus } from 'lucide-react'
import type { Definition, Source } from '@/shared/api'
import { Button } from '@/shared/ui/button'
import { credentialFields, exitLabel } from './model'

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
    .map((d) => ({ d, accounts: sources.filter((s) => s.platform === d.id) }))
    .filter(({ d, accounts }) =>
      [d.name, d.id, ...accounts.flatMap((s) => [s.name, s.account])].some((name) =>
        name?.toLowerCase().includes(needle),
      ),
    )
  if (!rows.length) return <p className="text-muted-foreground py-6 text-center">没有匹配的平台或账号</p>
  return (
    <div className="grid gap-5">
      {[true, false].map((browser) => {
        const group = rows.filter(({ d }) => d.browserSync === browser)
        if (!group.length) return null
        return (
          <section key={String(browser)} className="grid gap-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-medium">{browser ? 'CookieCloud 同步' : '手动添加'}</h3>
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
            <ul className="divide-y">
              {group.map(({ d, accounts }) => {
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
                      {browser
                        ? d.signIn && (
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
                        : (d.importable || !accounts.length) && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => add(d)}
                              aria-label={'手动添加 ' + d.name}
                            >
                              <Plus aria-hidden />
                              {d.importable ? '添加账号' : '添加'}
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
