import { useMutation } from '@tanstack/react-query'
import { ChevronLeft } from 'lucide-react'
import { useState } from 'react'
import { type Definition, type Source, saveIndexer, testIndexer } from '@/shared/api'
import { Button } from '@/shared/ui/button'
import { DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { Problem } from '@/shared/ui/feedback'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'
import { Switch } from '@/shared/ui/switch'
import { Credentials, SignInMethod } from './credentials'
import { accountFrom, complete, directMediaHint, exitLabel, signInFields } from './model'
export function Setup({
  definition,
  exits,
  back,
  done,
}: {
  definition: Definition
  exits: string[]
  back: () => void
  done: (source: Source) => void
}) {
  const site = definition.type === 'site'
  const [name, setName] = useState(definition.name)
  const [probe, setProbe] = useState(definition.probe ?? 'Ubuntu')
  const [exit, setExit] = useState(definition.route ? '' : (exits[0] ?? ''))
  const [withAccount, setWithAccount] = useState(definition.required)
  const [byCookie, setByCookie] = useState(false)
  const [values, setValues] = useState<Record<string, string>>({})
  const fields = signInFields(definition, byCookie)
  const check = useMutation({
    gcTime: 0,
    mutationFn: () =>
      testIndexer({
        name,
        platform: definition.id,
        exit,
        account: withAccount ? accountFrom(fields, values) : undefined,
        probe: site ? probe : undefined,
      }),
  })
  const save = useMutation({ gcTime: 0, mutationFn: saveIndexer, onSuccess: done })
  const busy = check.isPending || save.isPending
  const reset = () => {
    check.reset()
    save.reset()
  }
  const ready = !!name.trim() && !!exit && (!site || !!probe.trim()) && (!withAccount || complete(fields, values))
  return (
    <form
      className="grid gap-4 overflow-y-auto p-1"
      onSubmit={(event) => {
        event.preventDefault()
        if (check.data) save.mutate(check.data.token)
        else if (ready) check.mutate()
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {site ? '配置站点' : definition.importable ? '添加账号' : '添加音乐平台'} · {definition.name}
        </DialogTitle>
      </DialogHeader>
      <fieldset disabled={busy} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="indexer-name">{!site && definition.importable ? '账号备注' : '名称'}</Label>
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
        {definition.action && (
          <p className="text-muted-foreground text-xs">
            每次取种需要先确认{{ thanks: '致谢', comment: '评论', login: '重新登录' }[definition.action]}
            ，客户端无法自动取种。
          </p>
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
        {definition.importable && !definition.required && (
          <Label className="flex items-center justify-between gap-3 font-normal">
            使用账号
            <Switch
              checked={withAccount}
              onCheckedChange={(checked) => {
                reset()
                setWithAccount(checked)
              }}
            />
          </Label>
        )}
        {withAccount && (
          <>
            <SignInMethod
              definition={definition}
              byCookie={byCookie}
              change={(value) => {
                reset()
                setValues({})
                setByCookie(value)
              }}
            />
            <Credentials
              fields={fields}
              values={values}
              change={(key, value) => {
                reset()
                setValues((previous) => ({ ...previous, [key]: value }))
              }}
            />
          </>
        )}
      </fieldset>
      {check.data && (
        <p role="status" className="text-success">
          测试通过，可以保存。
        </p>
      )}
      {(check.error || save.error) && <Problem error={check.error || save.error} />}
      <DialogFooter className="mx-0 mb-0">
        <Button variant="ghost" disabled={busy} onClick={back}>
          <ChevronLeft aria-hidden />
          返回
        </Button>
        <Button type="submit" disabled={busy || !ready}>
          {check.data ? (save.isPending ? '保存中…' : '保存') : check.isPending ? '测试中…' : '测试'}
        </Button>
      </DialogFooter>
    </form>
  )
}
