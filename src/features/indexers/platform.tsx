import { useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, ChevronLeft, ChevronRight, RefreshCw, UserRound } from 'lucide-react'
import { useState } from 'react'
import { type Source, sourcesQuery, syncsQuery } from '@/shared/api'
import { Button } from '@/shared/ui/button'
import { DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import type { Choice } from './choices'
import { exitLabel } from './model'

export function Accounts({ saved, manage }: { saved: Source[]; manage: (s: Source) => void }) {
  return (
    <ul className="divide-y rounded-lg border">
      {saved.map((s) => (
        <li key={s.id}>
          <button
            type="button"
            className="hover:bg-muted flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left"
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
    <div className="grid min-h-0 gap-4">
      <DialogHeader>
        <DialogTitle>{item.name}</DialogTitle>
      </DialogHeader>
      <div className="grid min-h-0 gap-4 overflow-y-auto p-1">
        {saved.length > 0 && <Accounts saved={saved} manage={manage} />}
        {browser && (
          <section className="grid gap-3">
            <h3 className="font-medium">通过 CookieCloud 登录</h3>
            <p className="text-muted-foreground text-sm">
              {synced
                ? '用已配置 CookieCloud 的浏览器登录，等待扩展同步。验证通过后会自动添加。'
                : '先在设置中配置 CookieCloud，再用装有扩展的浏览器登录站点。同步成功后会自动添加。'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                nativeButton={false}
                variant={synced ? 'outline' : 'default'}
                render={<a href="/?page=settings" target="_blank" rel="noreferrer" />}
              >
                {synced ? '同步设置' : '配置同步'}
                <ArrowUpRight aria-hidden />
              </Button>
              <Button
                nativeButton={false}
                variant={synced ? 'default' : 'outline'}
                render={<a href={action.href} target="_blank" rel="noreferrer" />}
              >
                去登录
                <ArrowUpRight aria-hidden />
              </Button>
            </div>
            {checked && (
              <p role="status" className="text-muted-foreground text-xs">
                当前已连接 {saved.filter((s) => s.connected).length} 个账号。若尚未出现，请检查扩展的同步状态。
              </p>
            )}
          </section>
        )}
      </div>
      <DialogFooter className="flex-row justify-between sm:justify-between">
        <Button variant="ghost" onClick={back}>
          <ChevronLeft aria-hidden />
          返回
        </Button>
        {browser && (
          <Button variant="outline" onClick={refresh} disabled={refreshing}>
            <RefreshCw aria-hidden className={refreshing ? 'animate-spin' : ''} />
            刷新登录状态
          </Button>
        )}
      </DialogFooter>
    </div>
  )
}
