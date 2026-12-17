import { ArrowUpRight, Check, ChevronLeft, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/utils'
import { Button } from '@/shared/ui/button'
import { messages } from './messages'
import { type About, categoryName, languageName } from './rows'

export function Monogram({
  name,
  selected,
  enabled,
  className,
}: {
  name: string
  selected?: boolean
  enabled?: boolean
  className?: string
}) {
  const letter = Array.from(name.trim())[0]?.toUpperCase() ?? '?'
  return (
    <span
      aria-hidden
      className={cn(
        'relative grid size-9 shrink-0 place-items-center rounded-lg border bg-background text-sm font-semibold text-foreground/70 transition-colors',
        selected && 'border-primary bg-primary text-primary-foreground',
        className,
      )}
    >
      {selected ? <Check className="size-4" strokeWidth={3} /> : letter}
      {enabled && !selected && (
        <i className="bg-success ring-popover absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2" />
      )}
    </span>
  )
}

export function Section({
  title,
  count,
  hint,
  action,
  children,
}: {
  title: string
  count?: number
  hint?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="grid gap-1 pb-3">
      <header className="bg-popover/95 supports-backdrop-filter:bg-popover/80 sticky top-0 z-10 px-3 pt-3 pb-1.5 backdrop-blur">
        <div className="flex min-h-6 items-center justify-between gap-2">
          <h3 className="text-muted-foreground text-xs font-medium">
            {title}
            {count !== undefined && <span className="ml-1.5 tabular-nums opacity-70">{count}</span>}
          </h3>
          {action}
        </div>
        {hint && <div className="text-muted-foreground mt-0.5 text-xs">{hint}</div>}
      </header>
      {children}
    </section>
  )
}

export const rowClass =
  'flex min-h-14 w-full min-w-0 items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

export function RowText({ name, note, tone }: { name: string; note?: ReactNode; tone?: 'error' }) {
  return (
    <span className="min-w-0 flex-1">
      <strong className="block truncate font-medium">{name}</strong>
      {note && (
        <span className={cn('block truncate text-xs', tone === 'error' ? 'text-destructive' : 'text-muted-foreground')}>
          {note}
        </span>
      )}
    </span>
  )
}

export function SyncNotice({ synced }: { synced: boolean }) {
  const t = messages()
  const link = (
    <a
      href="/?page=settings"
      target="_blank"
      rel="noreferrer"
      className="text-primary inline-flex items-center gap-0.5 font-medium whitespace-nowrap hover:underline"
    >
      {synced ? t.syncSettings : t.openSettings}
      <ArrowUpRight className="size-3" aria-hidden />
    </a>
  )
  if (synced)
    return (
      <span>
        {t.sync.ready}
        {link}
      </span>
    )
  return (
    <span className="border-warning/30 bg-warning/10 text-foreground mt-1 flex items-start gap-2 rounded-lg border px-2.5 py-2">
      <TriangleAlert className="text-warning mt-px size-3.5 shrink-0" aria-hidden />
      <span>
        {t.sync.missing}
        {link}
      </span>
    </span>
  )
}

export function DetailHeader({ name, note, back }: { name: string; note: string; back: () => void }) {
  return (
    <div className="flex items-center gap-3 border-b px-4 py-3">
      <Button variant="ghost" size="icon-sm" onClick={back} aria-label={messages().detail.backToList}>
        <ChevronLeft aria-hidden />
      </Button>
      <Monogram name={name} />
      <div className="min-w-0">
        <h3 className="truncate font-medium">{name}</h3>
        <p className="text-muted-foreground truncate text-xs">{note}</p>
      </div>
    </div>
  )
}

export function AboutSite({ about }: { about: About }) {
  const t = messages().detail
  return (
    <section className="grid max-w-lg gap-3 rounded-xl border p-4">
      {about.description && (
        <p lang="en" className="text-sm">
          {about.description}
        </p>
      )}
      <dl className="text-muted-foreground grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
        <dt>{t.resources}</dt>
        <dd className="flex flex-wrap gap-1">
          {about.categories.map((c) => (
            <span key={c} className="bg-muted text-foreground rounded-md px-1.5 py-0.5">
              {categoryName(c)}
            </span>
          ))}
        </dd>
        {about.language && (
          <>
            <dt>{t.language}</dt>
            <dd className="text-foreground">{languageName(about.language)}</dd>
          </>
        )}
        <dt>{t.home}</dt>
        <dd className="min-w-0">
          <a
            href={about.home}
            target="_blank"
            rel="noreferrer"
            className="text-primary inline-flex max-w-full items-center gap-0.5 hover:underline"
          >
            <span className="truncate">{new URL(about.home).host}</span>
            <ArrowUpRight className="size-3 shrink-0" aria-hidden />
          </a>
        </dd>
      </dl>
    </section>
  )
}
