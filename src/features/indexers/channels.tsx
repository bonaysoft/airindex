import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { type Source, saveIndexer, sourcesQuery, testIndexer } from '@/shared/api'
import { cn } from '@/shared/lib/utils'
import { Button } from '@/shared/ui/button'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'
import { runBatch } from './choices'
import { messages } from './messages'
import { exitLabel } from './model'
import { Setup } from './setup'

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
  const [progress, setProgress] = useState(0)
  const [added, setAdded] = useState(0)
  const [errors, setErrors] = useState(new Map<string, string>())
  const configured = new Set(sources.map((s) => s.platform))
  const available = channels.filter((name) => !configured.has('telegram:' + name))
  const targets = available.filter((name) => selected.has(name))
  const all = targets.length === available.length
  const retry = targets.length > 0 && targets.every((name) => errors.has(name))
  const batch = useMutation({
    mutationFn: async (names: string[]) => {
      const failed = new Map<string, string>()
      await runBatch(
        names,
        async (name) => {
          const { token } = await testIndexer({ platform: 'telegram:' + name, exit })
          return saveIndexer(token)
        },
        (name, error) => {
          if (error) failed.set(name, error)
          setProgress((value) => value + 1)
        },
      )
      await cache.invalidateQueries({ queryKey: sourcesQuery.queryKey })
      void cache.invalidateQueries({ queryKey: ['tracks'] })
      return failed
    },
    onSuccess: (failed, names) => {
      const count = added + names.length - failed.size
      if (!failed.size) return finish(count)
      setAdded(count)
      setSelected(new Set(failed.keys()))
      setErrors(failed)
    },
    onSettled: () => lock(false),
  })
  const busy = batch.isPending
  if (manual) return <Setup exits={exits} done={done} back={() => setManual(false)} />
  return (
    <>
      <div className="grid gap-1 border-b px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-medium">{t.title}</h3>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setManual(true)}>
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
            {exits.length > 1 && (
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
            )}
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2" key={added + '-' + errors.size}>
        <fieldset disabled={busy} className="grid min-w-0 gap-1 sm:grid-cols-2" aria-label={t.title}>
          {available
            .sort((a, b) => Number(errors.has(b)) - Number(errors.has(a)))
            .map((name) => {
              const error = errors.get(name)
              return (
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
                    aria-label={'@' + name}
                    onChange={(event) => {
                      const next = new Set(selected)
                      if (event.target.checked) next.add(name)
                      else next.delete(name)
                      setSelected(next)
                    }}
                  />
                  <span className="min-w-0 break-all">
                    @{name}
                    {error && <span className="text-destructive block text-xs break-normal">{error}</span>}
                  </span>
                </label>
              )
            })}
        </fieldset>
        {!available.length && <p className="text-muted-foreground py-8 text-center">{t.empty}</p>}
      </div>
      <div className="bg-muted/40 flex items-center justify-between gap-2 border-t px-4 py-3">
        <span role="status" className="text-muted-foreground text-xs tabular-nums">
          {busy ? m.add.progress(progress, batch.variables.length) : errors.size ? t.failed(added, errors.size) : null}
        </span>
        <Button
          disabled={busy || !exit || !targets.length}
          onClick={() => {
            lock(true)
            setProgress(0)
            batch.mutate(targets)
          }}
        >
          {busy ? m.add.enabling : retry ? t.retry(targets.length) : t.add(targets.length)}
        </Button>
      </div>
    </>
  )
}
