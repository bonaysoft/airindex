import { useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, ChevronRight, RefreshCw, UserRound } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { type Source, sourcesQuery, syncsQuery } from '@/shared/api'
import { Button } from '@/shared/ui/button'
import type { Choice } from './choices'
import { AboutSite, DetailHeader } from './directory'
import { messages } from './messages'
import { exitLabel } from './model'
import { facts } from './rows'

export function Accounts({ saved, manage }: { saved: Source[]; manage: (s: Source) => void }) {
  const m = messages()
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
              <span className="block truncate font-medium">
                {s.account ?? (s.browserSync ? m.awaitingSignIn : m.noSignIn)}
              </span>
              <span className="text-muted-foreground block truncate text-xs">
                {m.exit(exitLabel(s.exit))} · {s.enabled ? m.enabled : m.disabled}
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
  const m = messages()
  const t = m.platform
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
            <h4 className="text-muted-foreground text-xs font-medium">{m.detail.added}</h4>
            <Accounts saved={saved} manage={manage} />
          </section>
        )}
        {browser && (
          <section className="grid max-w-lg gap-4">
            <h4 className="text-muted-foreground text-xs font-medium">{t.via}</h4>
            <ol className="grid gap-5">
              <Step n={1} title={synced ? t.configured : t.configure}>
                <p>{synced ? t.configuredNote : t.configureNote}</p>
                <div>
                  <Button
                    nativeButton={false}
                    size="sm"
                    variant={synced ? 'ghost' : 'default'}
                    render={<a href="/?page=settings" target="_blank" rel="noreferrer" />}
                  >
                    {synced ? m.syncSettings : m.openSettings}
                    <ArrowUpRight aria-hidden />
                  </Button>
                </div>
              </Step>
              <Step n={2} title={t.signInTo(item.name)}>
                <p>{t.signInNote}</p>
                <div>
                  <Button
                    nativeButton={false}
                    size="sm"
                    variant={synced ? 'default' : 'outline'}
                    render={<a href={action.href} target="_blank" rel="noreferrer" />}
                  >
                    {m.signIn}
                    <ArrowUpRight aria-hidden />
                  </Button>
                </div>
              </Step>
              <Step n={3} title={t.auto}>
                <p>{t.autoNote}</p>
                {checked && (
                  <p role="status" className="text-xs">
                    {t.connected(saved.filter((s) => s.connected).length)}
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
            {m.back}
          </Button>
          <Button variant="outline" onClick={refresh} disabled={refreshing}>
            <RefreshCw aria-hidden className={refreshing ? 'animate-spin' : ''} />
            {t.refresh}
          </Button>
        </div>
      )}
    </div>
  )
}
