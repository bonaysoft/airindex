import { AlertCircle, Check, Copy, LoaderCircle } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { RequestError } from '@/shared/api'
import { cn } from '@/shared/lib/utils'
import { Button } from './button'
import { Input } from './input'
import { messages } from './messages'

export function Loading({ label, className }: { label?: string; className?: string }) {
  return (
    <div role="status" className={cn('flex items-center justify-center gap-2 py-10 text-muted-foreground', className)}>
      <LoaderCircle className="size-4 animate-spin" aria-hidden />
      {label ?? messages().loading}
    </div>
  )
}

export function Problem({ error, retry }: { error: unknown; retry?: () => void }) {
  const t = messages()
  const expired = error instanceof RequestError && error.status === 401
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-destructive"
    >
      <AlertCircle className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        {expired ? t.expired : error instanceof RequestError ? error.message : t.failed}
      </span>
      {expired ? (
        <Button variant="outline" size="sm" render={<a href="/">{t.signIn}</a>} nativeButton={false} />
      ) : (
        retry && (
          <Button variant="outline" size="sm" onClick={retry}>
            {t.retry}
          </Button>
        )
      )}
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-12 text-center">
      <p className="font-medium">{title}</p>
      {children}
    </div>
  )
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-muted-foreground">{description}</p>}
      </div>
      {action}
    </header>
  )
}

export type Tone = 'ok' | 'warn' | 'off' | 'error'
const tones: Record<Tone, string> = {
  ok: 'bg-success',
  warn: 'bg-warning',
  off: 'bg-muted-foreground/50',
  error: 'bg-destructive',
}
export function StatusDot({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
      <i className={cn('size-2 shrink-0 rounded-full', tones[tone])} aria-hidden />
      {children}
    </span>
  )
}

export function CopyField({ value, label }: { value: string; label: string }) {
  const t = messages()
  const [feedback, setFeedback] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setFeedback(t.copied)
    } catch {
      setFeedback(t.copyManually)
    }
  }
  return (
    <div className="flex gap-2">
      <Input
        className="font-mono text-xs"
        value={value}
        readOnly
        aria-label={label}
        onFocus={(event) => event.currentTarget.select()}
      />
      <Button variant="outline" onClick={copy} aria-label={t.copyLabel(label)}>
        {feedback ? <Check aria-hidden /> : <Copy aria-hidden />}
        <span aria-live="polite">{feedback || t.copy}</span>
      </Button>
    </div>
  )
}
