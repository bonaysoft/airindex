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
  definition: Definition
  about?: About
  exits: string[]
  back: () => void
  done: (source: Source) => void
}) {
  const form = useId()
  const site = definition.type === 'site'
  const [name, setName] = useState(definition.name)
  const [probe, setProbe] = useState(definition.probe ?? 'Ubuntu')
  const [exit, setExit] = useState(definition.route ? '' : (exits[0] ?? ''))
  const [values, setValues] = useState<Record<string, string>>({})
  const fields = credentialFields(definition.fields)
  const check = useMutation({
    gcTime: 0,
    mutationFn: () =>
      testIndexer({
        name,
        platform: definition.id,
        exit,
        account: definition.required ? accountFrom(fields, values) : undefined,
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
    !!name.trim() && !!exit && (!site || !!probe.trim()) && (!definition.required || complete(fields, values))
  const note = site
    ? definition.required
      ? '私有站点 · 填写凭据并测试搜索后保存'
      : '公开站点 · 测试搜索后保存'
    : '音乐平台 · 填写凭据并测试后保存'
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DetailHeader name={definition.name} note={note} back={back} />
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
          {about && <AboutSite about={about} />}
          <div className="grid gap-2">
            <Label htmlFor="indexer-name">{site ? '名称' : '账号备注'}</Label>
            <Input
              id="indexer-name"
              maxLength={64}
              value={name}
              onChange={(e) => {
                reset()
                setName(e.target.value)
              }}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="indexer-exit">网络出口</Label>
            <NativeSelect
              id="indexer-exit"
              className="w-full"
              value={exit}
              onChange={(e) => {
                reset()
                setExit(e.target.value)
              }}
            >
              {definition.route && (
                <NativeSelectOption value="" disabled>
                  请选择隧道
                </NativeSelectOption>
              )}
              {exits.map((v) => (
                <NativeSelectOption key={v} value={v}>
                  {exitLabel(v)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {definition.directMedia && <p className="text-muted-foreground text-xs">{directMediaHint}</p>}
            {definition.route && (
              <p className="text-muted-foreground text-xs">选择隧道后，测试和后续请求都会通过它访问这个站点。</p>
            )}
          </div>
          {definition.required && fields.length > 0 && (
            <div className="grid gap-4 rounded-xl border p-4">
              <p className="text-sm font-medium">登录凭据</p>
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
              <Label htmlFor="indexer-probe">测试关键词</Label>
              <Input
                id="indexer-probe"
                maxLength={160}
                value={probe}
                onChange={(e) => {
                  reset()
                  setProbe(e.target.value)
                }}
              />
              <p className="text-muted-foreground text-xs">填一个这个站点一定能搜到的名称，搜到结果才能保存。</p>
            </div>
          )}
          {definition.action && (
            <p className="bg-muted text-muted-foreground rounded-lg px-3 py-2 text-xs">
              每次取种需要先确认{{ thanks: '致谢', comment: '评论', login: '重新登录' }[definition.action]}
              ，客户端无法自动取种。
            </p>
          )}
          {check.data && (
            <p
              role="status"
              className="border-success/30 bg-success/10 text-success flex items-center gap-2 rounded-lg border px-3 py-2"
            >
              <CircleCheck className="size-4" aria-hidden />
              测试通过，可以保存。
            </p>
          )}
          {(check.error || save.error) && <Problem error={check.error || save.error} />}
        </fieldset>
      </form>
      <div className="bg-muted/40 flex items-center justify-between gap-3 border-t px-5 py-3">
        <div className="flex items-center gap-2 text-xs">
          <Step n={1} done={!!check.data} active={!check.data}>
            测试
          </Step>
          <span className="bg-border h-px w-4" aria-hidden />
          <Step n={2} done={false} active={!!check.data}>
            保存
          </Step>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" disabled={busy} onClick={back}>
            返回
          </Button>
          <Button type="submit" form={form} disabled={busy || !ready}>
            {check.data ? (save.isPending ? '保存中…' : '保存') : check.isPending ? '测试中…' : '测试'}
          </Button>
        </div>
      </div>
    </div>
  )
}
