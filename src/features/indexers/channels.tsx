import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { addChannels, type Source, sourcesQuery } from '@/shared/api'
import { cn } from '@/shared/lib/utils'
import { Button } from '@/shared/ui/button'
import { Problem } from '@/shared/ui/feedback'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'
import { messages } from './messages'
import { exitLabel } from './model'

export function ChannelDirectory({
  channels,
  sources,
  exits,
  done,
  lock,
  finish,
}: {
  channels: string[]
  sources: Source[]
  exits: string[]
  done: (source: Source) => void
  lock: (value: boolean) => void
  finish: (count: number) => void
}) {
  const cache = useQueryClient()
  const m = messages()
  const t = m.add.channels
  const [manual, setManual] = useState(false)
  const [exit, setExit] = useState(exits[0] ?? '')
  const [selected, setSelected] = useState(new Set<string>())
  const [channel, setChannel] = useState('')
  const username = channel.trim().replace(/^@/, '').toLowerCase()
  const configured = new Set(sources.map((s) => s.platform.toLowerCase()))
  const duplicate = configured.has(`telegram:${username}`)
  const available = channels.filter((name) => !configured.has(`telegram:${name}`))
  const targets = available.filter((name) => selected.has(name))
  const all = targets.length === available.length
  const batch = useMutation({
    mutationFn: (names: string[]) => addChannels(names, exit),
    onSuccess: async ({ added }) => {
      await cache.invalidateQueries({ queryKey: sourcesQuery.queryKey })
      void cache.invalidateQueries({ queryKey: ['tracks'] })
      if (manual && added.length) done(added[0])
      else finish(added.length)
    },
    onSettled: () => lock(false),
  })
  const busy = batch.isPending
  const save = (names: string[]) => {
    lock(true)
    batch.mutate(names)
  }
  const exitPicker = exits.length > 1 && (
    <NativeSelect
      size="sm"
      aria-label={m.setup.exit}
      value={exit}
      onChange={(e) => setExit(e.target.value)}
      disabled={busy}
    >
      {exits.map((value) => (
        <NativeSelectOption key={value} value={value}>
          {exitLabel(value)}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
  if (manual) {
    const ready = !busy && !!exit && !duplicate && /^[a-z][a-z0-9_]{4,31}$/.test(username)
    return (
      <form
        className="grid gap-4 p-5"
        onSubmit={(event) => {
          event.preventDefault()
          if (ready) save([username])
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="indexer-channel">{m.setup.channel}</Label>
          <Input
            id="indexer-channel"
            placeholder="@channel"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            value={channel}
            onChange={(e) => {
              batch.reset()
              setChannel(e.target.value)
            }}
          />
          <p role="status" className="text-muted-foreground text-xs">
            {duplicate ? t.duplicate : m.setup.channelHint}
          </p>
        </div>
        {exitPicker}
        {batch.error && <Problem error={batch.error} />}
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              batch.reset()
              setManual(false)
            }}
          >
            {m.back}
          </Button>
          <Button type="submit" disabled={!ready}>
            {busy ? m.setup.saving : m.setup.save}
          </Button>
        </div>
      </form>
    )
  }
  return (
    <>
      <div className="grid gap-1 border-b px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-medium">{t.title}</h3>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => {
              batch.reset()
              setManual(true)
            }}
          >
            <Plus aria-hidden />
            {t.manual}
          </Button>
        </div>
        <p className="text-muted-foreground text-xs">{t.note}</p>
        {available.length > 0 && (
          <div className="mt-2 flex items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="xs"
              className="text-primary"
              disabled={busy}
              onClick={() => setSelected(new Set(all ? [] : available))}
            >
              {all ? t.clear : t.select}
            </Button>
            {exitPicker}
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        <fieldset disabled={busy} className="grid min-w-0 gap-1 sm:grid-cols-2" aria-label={t.title}>
          {available.map((name) => (
            <label
              key={name}
              className={cn(
                'hover:bg-muted/70 flex min-w-0 cursor-pointer items-start gap-2 rounded-lg px-3 py-2 has-focus-visible:ring-2 has-focus-visible:ring-ring',
                selected.has(name) && 'bg-primary/6',
              )}
            >
              <input
                className="accent-primary mt-1 shrink-0"
                type="checkbox"
                checked={selected.has(name)}
                aria-label={`@${name}`}
                onChange={(event) => {
                  const next = new Set(selected)
                  if (event.target.checked) next.add(name)
                  else next.delete(name)
                  setSelected(next)
                }}
              />
              <span className="min-w-0 break-all">@{name}</span>
            </label>
          ))}
        </fieldset>
        {!available.length && <p className="text-muted-foreground py-8 text-center">{t.empty}</p>}
      </div>
      <div className="bg-muted/40 flex items-center justify-between gap-2 border-t px-4 py-3">
        <div role="status">{batch.error && <Problem error={batch.error} />}</div>
        <Button disabled={busy || !exit || !targets.length} onClick={() => save(targets)}>
          {busy ? m.setup.saving : batch.error ? t.retry(targets.length) : t.add(targets.length)}
        </Button>
      </div>
    </>
  )
}
