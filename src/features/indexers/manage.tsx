import { useMutation, useQuery } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { useState } from 'react'
import {
  diagnoseIndexer,
  disconnect,
  exitsQuery,
  importSource,
  removeIndexer,
  type Source,
  setSourceExit,
  updateIndexer,
} from '@/shared/api'
import { Button } from '@/shared/ui/button'
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { Problem, StatusDot } from '@/shared/ui/feedback'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'
import { Credentials, SignInMethod } from './credentials'
import { accountFrom, complete, directMediaHint, exitLabel, signInFields } from './model'

export function ExitChoice({
  source,
  exits,
  allowed,
  done,
}: {
  source: Pick<Source, 'id' | 'name' | 'exit' | 'directMedia'>
  exits: string[]
  allowed: string[]
  done: () => void
}) {
  const [draft, setDraft] = useState(source.exit)
  const save = useMutation({ mutationFn: (exit: string) => setSourceExit(source.id, exit), onSuccess: done })
  const missing = !exits.includes(source.exit)
  return (
    <div className="grid gap-2">
      <Label htmlFor="manage-exit">网络出口</Label>
      <div className="flex gap-2">
        <NativeSelect
          id="manage-exit"
          className="w-full"
          aria-label={`${source.name}的网络出口`}
          disabled={save.isPending}
          value={draft}
          onChange={(event) => {
            save.reset()
            setDraft(event.currentTarget.value)
          }}
        >
          {!allowed.includes(draft) && (
            <NativeSelectOption disabled value={draft}>
              {exitLabel(draft)}（不可用）
            </NativeSelectOption>
          )}
          {allowed.map((id) => (
            <NativeSelectOption key={id} value={id}>
              {exitLabel(id)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button
          variant="outline"
          disabled={draft === source.exit || !allowed.includes(draft) || save.isPending}
          onClick={() => save.mutate(draft)}
        >
          {save.isPending ? '保存中…' : '更换'}
        </Button>
      </div>
      {source.directMedia && <p className="text-muted-foreground text-xs">{directMediaHint}</p>}
      {missing && <p className="text-destructive text-xs">这个出口已经不存在，请换一个。在更换前它不会改用直连。</p>}
      {save.error && <Problem error={save.error} />}
    </div>
  )
}

function Connect({ source, done, cancel }: { source: Source; done: () => void; cancel: () => void }) {
  const [byCookie, setByCookie] = useState(false)
  const [values, setValues] = useState<Record<string, string>>({})
  const [probe, setProbe] = useState(source.probe ?? 'Ubuntu')
  const fields = signInFields(source, byCookie)
  const connect = useMutation({
    gcTime: 0,
    mutationFn: () => importSource(source.id, accountFrom(fields, values), source.probeOnConnect ? probe : undefined),
    onSuccess: done,
  })
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        connect.mutate()
      }}
    >
      <DialogHeader>
        <DialogTitle>连接{source.name}的账号</DialogTitle>
        {source.connected && (
          <DialogDescription>连接后会替换「{source.account}」，之前发出的下载链接会失效。</DialogDescription>
        )}
      </DialogHeader>
      <fieldset className="grid gap-4" disabled={connect.isPending}>
        {source.probeOnConnect && (
          <div className="grid gap-2">
            <Label htmlFor="connect-probe">测试关键词</Label>
            <Input id="connect-probe" maxLength={160} value={probe} onChange={(e) => setProbe(e.target.value)} />
          </div>
        )}
        <SignInMethod
          definition={source}
          byCookie={byCookie}
          change={(value) => {
            setValues({})
            setByCookie(value)
          }}
        />
        <Credentials
          fields={fields}
          values={values}
          change={(key, value) => setValues((previous) => ({ ...previous, [key]: value }))}
        />
      </fieldset>
      {connect.error && <Problem error={connect.error} />}
      <DialogFooter>
        <Button variant="ghost" disabled={connect.isPending} onClick={cancel}>
          返回
        </Button>
        <Button type="submit" disabled={connect.isPending || !complete(fields, values)}>
          {connect.isPending ? '连接中…' : '连接'}
        </Button>
      </DialogFooter>
    </form>
  )
}

type Mode = 'edit' | 'connect' | 'disconnect' | 'delete'

export function ManageIndexer({ source, done }: { source: Source; done: (closed?: boolean) => void }) {
  const [mode, setMode] = useState<Mode>('edit')
  const [name, setName] = useState(source.name)
  const [probe, setProbe] = useState(source.probe ?? 'Ubuntu')
  const network = useQuery(exitsQuery)
  const site = source.platform.startsWith('bt:')
  const check = useMutation({ mutationFn: () => diagnoseIndexer(source.id, site ? probe : undefined) })
  const rename = useMutation({
    mutationFn: () => updateIndexer(source.id, name.trim(), source.enabled),
    onSuccess: () => done(),
  })
  const remove = useMutation({ mutationFn: () => removeIndexer(source.id), onSuccess: () => done(true) })
  const signOut = useMutation({
    mutationFn: () => disconnect(source.id),
    onSuccess: () => {
      setMode('edit')
      done()
    },
  })
  if (mode === 'connect')
    return (
      <Connect
        source={source}
        cancel={() => setMode('edit')}
        done={() => {
          setMode('edit')
          done()
        }}
      />
    )
  if (mode === 'delete' || mode === 'disconnect') {
    const deleting = mode === 'delete'
    const action = deleting ? remove : signOut
    return (
      <div className="grid gap-4">
        <DialogHeader>
          <DialogTitle>
            {deleting ? '删除' : '断开'}「{source.name}」{deleting ? '' : '的账号'}？
          </DialogTitle>
          <DialogDescription>
            {deleting
              ? '删除后客户端不能再搜索它，已经发出的下载链接也会失效。'
              : '断开后客户端不能再通过这个账号下载。'}
            {deleting && source.sync && ' 浏览器下次同步到这个站点的登录时会重新添加它；只想暂时不用，关掉它即可。'}
          </DialogDescription>
        </DialogHeader>
        {action.error && <Problem error={action.error} />}
        <DialogFooter>
          <Button variant="ghost" disabled={action.isPending} onClick={() => setMode('edit')}>
            取消
          </Button>
          <Button variant="destructive" disabled={action.isPending} onClick={() => action.mutate()}>
            {action.isPending ? '处理中…' : deleting ? '删除' : '断开'}
          </Button>
        </DialogFooter>
      </div>
    )
  }
  const route = network.data?.sources.find((item) => item.id === source.id)
  const exits = network.data?.exits ?? []
  const allowed = route?.allowedExits ?? (route?.directOnly ? ['direct'] : exits)
  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{source.name}</DialogTitle>
        <DialogDescription className="font-mono text-xs">{source.id}</DialogDescription>
      </DialogHeader>
      <form
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          rename.mutate()
        }}
      >
        <Label htmlFor="manage-name">名称</Label>
        <div className="flex gap-2">
          <Input id="manage-name" maxLength={64} value={name} onChange={(e) => setName(e.target.value)} />
          <Button
            type="submit"
            variant="outline"
            disabled={rename.isPending || !name.trim() || name.trim() === source.name}
          >
            {rename.isPending ? '保存中…' : '改名'}
          </Button>
        </div>
        {rename.error && <Problem error={rename.error} />}
      </form>
      {network.data && <ExitChoice source={source} exits={exits} allowed={allowed} done={() => done()} />}
      {network.error && <Problem error={network.error} retry={network.refetch} />}
      {(source.browserSync || source.importable) && (
        <div className="grid gap-2">
          <p className="text-sm font-medium">账号</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex-1">
              <StatusDot tone={source.connected ? 'ok' : 'warn'}>
                {source.connected ? (source.account ?? '已登录') : '未登录'}
                {source.browserSync && ' · CookieCloud 同步'}
              </StatusDot>
            </span>
            {source.browserSync && !source.connected && source.signIn && (
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={
                  <a href={source.signIn} target="_blank" rel="noreferrer">
                    去登录
                    <ExternalLink aria-hidden />
                  </a>
                }
              />
            )}
            {source.importable && (
              <Button variant="outline" size="sm" onClick={() => setMode('connect')}>
                {source.connected ? '重新连接' : '连接账号'}
              </Button>
            )}
            {source.importable && source.connected && (
              <Button variant="ghost" size="sm" onClick={() => setMode('disconnect')}>
                断开
              </Button>
            )}
          </div>
          {source.browserSync && (
            <p className="text-muted-foreground text-xs">登录状态由 CookieCloud 同步，在浏览器里保持登录即可续期。</p>
          )}
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor="manage-probe">测试</Label>
        <div className="flex gap-2">
          {site && (
            <Input
              id="manage-probe"
              aria-label="测试关键词"
              maxLength={160}
              value={probe}
              onChange={(e) => {
                check.reset()
                setProbe(e.target.value)
              }}
            />
          )}
          <Button
            variant="outline"
            disabled={check.isPending || (site && !probe.trim())}
            onClick={() => check.mutate()}
          >
            {check.isPending ? '测试中…' : '测试搜索'}
          </Button>
        </div>
        {check.data && (
          <p role="status" className="text-success text-xs">
            {source.connected ? '账号有效，' : ''}搜索正常 · {exitLabel(check.data.exit)}
            {check.data.region && ` · ${check.data.region} / ${check.data.colo}`}
          </p>
        )}
        {check.error && <Problem error={check.error} />}
      </div>
      <DialogFooter className="sm:justify-between">
        <Button variant="destructive" onClick={() => setMode('delete')}>
          删除
        </Button>
      </DialogFooter>
    </div>
  )
}
