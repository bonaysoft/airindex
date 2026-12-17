import { useMutation, useQuery } from '@tanstack/react-query'
import { ChevronLeft, ExternalLink, Search } from 'lucide-react'
import { useState } from 'react'
import { type Definition, request, type Source, saveIndexer, testIndexer } from '@/shared/api'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { Loading, Problem } from '@/shared/ui/feedback'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'
import { Switch } from '@/shared/ui/switch'
import { catalog } from '../../../shared/catalog'
import { Credentials, SignInMethod } from './credentials'
import { accountFrom, complete, directMediaHint, exitLabel, signInFields } from './model'
import { definitionRow, type Filter, filters, kindLabels, siteRow, visible } from './rows'

const PAGE = 60

function Picker({
  directory,
  routes,
  sources,
  synced,
  choose,
}: {
  directory: Definition[]
  routes: Record<string, string[]>
  sources: Source[]
  synced: boolean
  choose: (d: Definition) => void
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('')
  const [limit, setLimit] = useState(PAGE)
  const sites = useQuery({
    queryKey: ['cardigann'],
    queryFn: ({ signal }) => request('/cardigann.json', catalog, 'GET', undefined, signal),
  })
  const connected = new Set(sources.filter((s) => s.connected).map((s) => s.platform))
  const rows = visible(
    [...directory.map(definitionRow), ...(sites.data?.sites.map((group) => siteRow(group, routes)) ?? [])],
    query,
    filter,
  )
  return (
    <div className="grid min-h-0 gap-3">
      <DialogHeader>
        <DialogTitle>添加索引器</DialogTitle>
      </DialogHeader>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" aria-hidden />
          <Input
            type="search"
            className="pl-8"
            aria-label="搜索站点或音乐平台"
            placeholder="搜索站点或音乐平台…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(PAGE)
            }}
          />
        </div>
        <fieldset className="flex gap-1" aria-label="按类型筛选">
          {filters.map(([value, label]) => (
            <Button
              key={value}
              size="sm"
              variant={filter === value ? 'secondary' : 'ghost'}
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value)
                setLimit(PAGE)
              }}
            >
              {label}
            </Button>
          ))}
        </fieldset>
      </div>
      {rows.some((row) => row.action.type === 'signin') && (
        <p className="text-muted-foreground text-xs">
          {synced
            ? '「去登录」打开站点。在浏览器里登录后，CookieCloud 同步过来时会自动添加。'
            : '「去登录」的站点通过浏览器同步添加，请先在「设置 › 浏览器同步」创建同步密钥。'}
        </p>
      )}
      <ul className="-mx-1 max-h-[55dvh] divide-y overflow-y-auto px-1" aria-label="可添加的站点">
        {rows.slice(0, limit).map((row) => (
          <li key={row.key} className="flex items-center gap-3 py-2.5" data-muted={row.action.type === 'none'}>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <strong className="truncate font-medium">{row.name}</strong>
                <Badge variant="outline">{kindLabels[row.kind]}</Badge>
              </div>
              <p className="text-muted-foreground truncate text-xs">
                {row.note}
                {row.action.type === 'signin' && row.platform && connected.has(row.platform) && ' · 已登录'}
              </p>
            </div>
            {row.action.type === 'signin' && (
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={
                  <a href={row.action.href} target="_blank" rel="noreferrer">
                    去登录
                    <ExternalLink aria-hidden />
                  </a>
                }
              />
            )}
            {row.action.type === 'add' && (
              <Button
                size="sm"
                aria-label={`添加 ${row.name}`}
                onClick={() => row.action.type === 'add' && choose(row.action.definition)}
              >
                添加
              </Button>
            )}
          </li>
        ))}
      </ul>
      {sites.error && <Problem error={sites.error} retry={() => sites.refetch()} />}
      {!sites.data && !sites.error && <Loading label="正在加载站点…" className="py-4" />}
      {sites.data && !rows.length && <p className="text-muted-foreground py-6 text-center">没有匹配的站点或平台。</p>}
      {rows.length > limit && (
        <Button variant="ghost" onClick={() => setLimit(limit + PAGE)}>
          显示更多（还有 {rows.length - limit} 个）
        </Button>
      )}
    </div>
  )
}

function Setup({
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
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (check.data) save.mutate(check.data.token)
        else if (ready) check.mutate()
      }}
    >
      <DialogHeader>
        <DialogTitle>添加{definition.name}</DialogTitle>
      </DialogHeader>
      <fieldset disabled={busy} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="indexer-name">名称</Label>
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
      <DialogFooter>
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

export function AddIndexer({
  directory,
  routes,
  exits,
  sources,
  synced,
  done,
}: {
  directory: Definition[]
  routes: Record<string, string[]>
  exits: string[]
  sources: Source[]
  synced: boolean
  done: (source: Source) => void
}) {
  const [chosen, choose] = useState<Definition>()
  if (!chosen) return <Picker directory={directory} routes={routes} sources={sources} synced={synced} choose={choose} />
  return (
    <Setup
      definition={chosen}
      exits={chosen.allowedExits ?? (chosen.type === 'site' && !chosen.required ? ['direct'] : exits)}
      back={() => choose(undefined)}
      done={done}
    />
  )
}
