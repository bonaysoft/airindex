import { useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, ChevronRight, RefreshCw, UserRound } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { type Source, sourcesQuery, syncsQuery } from '@/shared/api'
import { Button } from '@/shared/ui/button'
import type { Choice } from './choices'
import { AboutSite, DetailHeader } from './directory'
import { exitLabel } from './model'
import { facts } from './rows'

export function Accounts({ saved, manage }: { saved: Source[]; manage: (s: Source) => void }) {
  return (
    <ul className="divide-y rounded-xl border">
      {saved.map((s) => (
        <li key={s.id}>
          <button
            type="button"
            className="hover:bg-muted flex w-full items-center gap-3 px-3 py-2.5 text-left first:rounded-t-xl last:rounded-b-xl"
            onClick={() => manage(s)}
          >
            <UserRound className="text-muted-foreground size-4" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{s.name}</span>
              <span className="text-muted-foreground block truncate text-xs">
                {s.account ?? (s.browserSync ? '待登录' : '无需登录')} · {exitLabel(s.exit)} ·{' '}
                {s.enabled ? '已启用' : '已停用'}
              </span>
            </span>
            <ChevronRight className="text-muted-foreground size-4" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[1.5rem_1fr] gap-x-3 gap-y-1">
      <span className="bg-muted text-muted-foreground grid size-6 place-items-center rounded-full text-xs font-medium tabular-nums">
        {n}
      </span>
      <p className="self-center font-medium">{title}</p>
      <div className="text-muted-foreground col-start-2 grid gap-2 text-sm">{children}</div>
    </li>
  )
}

export function Platform({
  item,
  synced,
  manage,
  back,
}: {
  item: Choice
  synced: boolean
  manage: (s: Source) => void
  back: () => void
}) {
  const cache = useQueryClient()
  const [refreshing, setRefreshing] = useState(false)
  const [checked, setChecked] = useState(false)
  const { action, saved } = item
  const browser = action.type === 'signin'
  async function refresh() {
    setRefreshing(true)
    try {
      await Promise.all([sourcesQuery, syncsQuery].map((q) => cache.invalidateQueries({ queryKey: q.queryKey })))
      setChecked(true)
    } finally {
      setRefreshing(false)
    }
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DetailHeader name={item.name} note={item.about ? facts(item.about) : item.note} back={back} />
      <div className="grid min-h-0 flex-1 content-start gap-6 overflow-y-auto px-5 py-5">
        {item.about && <AboutSite about={item.about} />}
        {saved.length > 0 && (
          <section className="grid max-w-lg gap-2">
            <h4 className="text-muted-foreground text-xs font-medium">已添加</h4>
            <Accounts saved={saved} manage={manage} />
          </section>
        )}
        {browser && (
          <section className="grid max-w-lg gap-4">
            <h4 className="text-muted-foreground text-xs font-medium">通过 CookieCloud 连接</h4>
            <ol className="grid gap-5">
              <Step n={1} title={synced ? 'CookieCloud 已配置' : '配置 CookieCloud'}>
                <p>
                  {synced
                    ? '浏览器扩展已有同步密钥，可以直接登录。'
                    : '在设置中创建同步密钥，填入浏览器的 CookieCloud 扩展。'}
                </p>
                <div>
                  <Button
                    nativeButton={false}
                    size="sm"
                    variant={synced ? 'ghost' : 'default'}
                    render={<a href="/?page=settings" target="_blank" rel="noreferrer" />}
                  >
                    {synced ? '同步设置' : '去设置'}
                    <ArrowUpRight aria-hidden />
                  </Button>
                </div>
              </Step>
              <Step n={2} title={'登录 ' + item.name}>
                <p>用装有扩展的浏览器登录站点，保持登录并等待同步。</p>
                <div>
                  <Button
                    nativeButton={false}
                    size="sm"
                    variant={synced ? 'default' : 'outline'}
                    render={<a href={action.href} target="_blank" rel="noreferrer" />}
                  >
                    去登录
                    <ArrowUpRight aria-hidden />
                  </Button>
                </div>
              </Step>
              <Step n={3} title="自动添加">
                <p>同步到的会话验证通过后会自动添加为索引器。</p>
                {checked && (
                  <p role="status" className="text-xs">
                    当前已连接 {saved.filter((s) => s.connected).length} 个账号。若尚未出现，请检查扩展的同步状态。
                  </p>
                )}
              </Step>
            </ol>
          </section>
        )}
      </div>
      {browser && (
        <div className="bg-muted/40 flex items-center justify-end gap-2 border-t px-5 py-3">
          <Button variant="ghost" onClick={back}>
            返回
          </Button>
          <Button variant="outline" onClick={refresh} disabled={refreshing}>
            <RefreshCw aria-hidden className={refreshing ? 'animate-spin' : ''} />
            刷新登录状态
          </Button>
        </div>
      )}
    </div>
  )
}
