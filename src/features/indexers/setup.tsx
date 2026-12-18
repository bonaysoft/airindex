import { useMutation } from '@tanstack/react-query'
import { CircleCheck } from 'lucide-react'
import { useId, useState } from 'react'
import { type Definition, type Source, saveIndexer, testIndexer } from '@/shared/api'
import { cn } from '@/shared/lib/utils'
import { Button } from '@/shared/ui/button'
import { Problem } from '@/shared/ui/feedback'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'
import { Credentials } from './credentials'
import { AboutSite, DetailHeader } from './directory'
import { messages } from './messages'
import { accountFrom, complete, credentialFields, directMediaHint, exitLabel } from './model'
import type { About } from './rows'

function Step({ n, done, active, children }: { n: number; done: boolean; active: boolean; children: string }) {
  return (
    <span className={cn('flex items-center gap-1.5', active || done ? 'text-foreground' : 'text-muted-foreground')}>
      <span
        className={cn(
          'grid size-5 place-items-center rounded-full border text-[11px] font-medium tabular-nums',
          done && 'border-success bg-success text-background',
          active && !done && 'border-primary text-primary',
        )}
      >
        {done ? '✓' : n}
      </span>
      {children}
    </span>
  )
}

export function Setup({
  definition,
  about,
  exits,
  back,
  done,
}: {
  definition?: Definition
  about?: About
  exits: string[]
  back?: () => void
  done: (source: Source) => void
}) {
  const form = useId()
  const m = messages()
  const t = m.setup
  const site = definition?.type !== 'music'
  const [channel, setChannel] = useState('')
  const username = channel.trim().replace(/^@/, '').toLowerCase()
  const [probe, setProbe] = useState(definition ? (definition.probe ?? 'Ubuntu') : '')
  const [exit, setExit] = useState(definition?.route ? '' : (exits[0] ?? ''))
  const [values, setValues] = useState<Record<string, string>>({})
  const fields = credentialFields(definition?.fields ?? [])
  const check = useMutation({
    gcTime: 0,
    mutationFn: () =>
      testIndexer({
        platform: definition?.id ?? `telegram:${username}`,
        exit,
        account: definition?.required ? accountFrom(fields, values) : undefined,
        probe: site ? probe : undefined,
      }),
  })
  const save = useMutation({ gcTime: 0, mutationFn: saveIndexer, onSuccess: done })
  const busy = check.isPending || save.isPending
  const reset = () => {
    check.reset()
    save.reset()
  }
  const ready =
    (!!definition || /^[a-z][a-z0-9_]{4,31}$/.test(username)) &&
    !!exit &&
    (!site || !!probe.trim()) &&
    (!definition?.required || complete(fields, values))
  const note = t.notes[site ? (definition?.required ? 'private' : 'public') : 'music']
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {definition && back && <DetailHeader name={definition.name} note={note} back={back} />}
      <form
        id={form}
        className="min-h-0 flex-1 overflow-y-auto"
        onSubmit={(event) => {
          event.preventDefault()
          if (check.data) save.mutate(check.data.token)
          else if (ready) check.mutate()
        }}
      >
        <fieldset disabled={busy} className="grid max-w-lg gap-5 px-5 py-5">
          {!definition && (
            <div className="grid gap-2">
              <Label htmlFor="indexer-channel">{t.channel}</Label>
              <Input
                id="indexer-channel"
                placeholder="@channel"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                maxLength={33}
                value={channel}
                onChange={(e) => {
                  reset()
                  setChannel(e.target.value)
                }}
              />
              <p className="text-muted-foreground text-xs">{t.channelHint}</p>
            </div>
          )}
          {about && <AboutSite about={about} />}
          <div className="grid gap-2">
            <Label htmlFor="indexer-exit">{t.exit}</Label>
            <NativeSelect
              id="indexer-exit"
              className="w-full"
              value={exit}
              onChange={(e) => {
                reset()
                setExit(e.target.value)
              }}
            >
              {definition?.route && (
                <NativeSelectOption value="" disabled>
                  {t.chooseTunnel}
                </NativeSelectOption>
              )}
              {exits.map((v) => (
                <NativeSelectOption key={v} value={v}>
                  {exitLabel(v)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {definition?.directMedia && <p className="text-muted-foreground text-xs">{directMediaHint()}</p>}
            {definition?.route && <p className="text-muted-foreground text-xs">{t.tunnelHint}</p>}
          </div>
          {definition?.required && fields.length > 0 && (
            <div className="grid gap-4 rounded-xl border p-4">
              <p className="text-sm font-medium">{t.credentials}</p>
              <Credentials
                fields={fields}
                values={values}
                change={(key, value) => {
                  reset()
                  setValues((previous) => ({ ...previous, [key]: value }))
                }}
              />
            </div>
          )}
          {site && (
            <div className="grid gap-2">
              <Label htmlFor="indexer-probe">{t.testQuery}</Label>
              <Input
                id="indexer-probe"
                maxLength={160}
                value={probe}
                onChange={(e) => {
                  reset()
                  setProbe(e.target.value)
                }}
              />
              <p className="text-muted-foreground text-xs">{definition ? t.testQueryHint : t.channelQueryHint}</p>
            </div>
          )}
          {definition?.action && (
            <p className="bg-muted text-muted-foreground rounded-lg px-3 py-2 text-xs">{t.action(definition.action)}</p>
          )}
          {check.data && (
            <p
              role="status"
              className="border-success/30 bg-success/10 text-success flex items-center gap-2 rounded-lg border px-3 py-2"
            >
              <CircleCheck className="size-4" aria-hidden />
              {t.passed}
            </p>
          )}
          {(check.error || save.error) && <Problem error={check.error || save.error} />}
        </fieldset>
      </form>
      <div className="bg-muted/40 flex items-center justify-between gap-3 border-t px-5 py-3">
        <div className="flex items-center gap-2 text-xs">
          <Step n={1} done={!!check.data} active={!check.data}>
            {t.test}
          </Step>
          <span className="bg-border h-px w-4" aria-hidden />
          <Step n={2} done={false} active={!!check.data}>
            {t.save}
          </Step>
        </div>
        <div className="flex gap-2">
          {back && (
            <Button variant="ghost" disabled={busy} onClick={back}>
              {m.back}
            </Button>
          )}
          <Button type="submit" form={form} disabled={busy || !ready}>
            {check.data ? (save.isPending ? t.saving : t.save) : check.isPending ? t.testing : t.test}
          </Button>
        </div>
      </div>
    </div>
  )
}
