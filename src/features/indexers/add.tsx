import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AudioLines, Check, ChevronRight, Globe, Lock, Search, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { type Definition, request, type Source, sourcesQuery } from '@/shared/api'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { Loading, Problem } from '@/shared/ui/feedback'
import { Input } from '@/shared/ui/input'
import { catalog } from '../../../shared/catalog'
import { type Choice, choices, enableBatch, selectable } from './choices'
import type { Kind } from './model'
import { MusicDirectory } from './music'
import { Platform } from './platform'
import { definitionRow, siteRow, visible } from './rows'
import { Setup } from './setup'

const tabs = [
  ['public', '公开 BT', Globe],
  ['private', '私有 PT', Lock],
  ['music', '音乐', AudioLines],
] as const
const pageSize = 50

function actionLabel(item: Choice) {
  if (item.saved.length) return item.saved.some((s) => s.enabled) ? '已启用' : '已停用'
  if (item.action.type === 'signin') return '去登录'
  if (item.action.type === 'add') return item.action.definition.required ? '配置' : '添加'
}

export function DirectoryItem({
  item,
  selected,
  toggle,
  open,
  error,
}: {
  item: Choice
  selected: boolean
  toggle: () => void
  open: () => void
  error?: string
}) {
  const multi = selectable(item)
  const title = (
    <span className="flex min-w-0 items-center gap-2">
      <strong className="truncate font-medium">{item.name}</strong>
      {item.recommended && (
        <Badge variant="secondary" className="bg-primary/10 text-primary">
          推荐
        </Badge>
      )}
    </span>
  )
  const subtitle = (
    <span className="text-muted-foreground block truncate text-xs">
      {item.note}
      {multi && item.saved.length > 0 ? ' · 已停用' : ''}
    </span>
  )
  return (
    <li className="min-w-0">
      <div className="hover:bg-muted/60 flex min-w-0 items-center rounded-lg px-2 has-checked:bg-primary/5">
        {multi ? (
          <>
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5">
              <input
                type="checkbox"
                aria-label={item.name}
                checked={selected}
                onChange={toggle}
                className="accent-primary size-4 shrink-0"
              />
              <span className="min-w-0">
                {title}
                {subtitle}
              </span>
            </label>
            <Button size="icon-sm" variant="ghost" aria-label={'配置 ' + item.name} title="单独配置" onClick={open}>
              <SlidersHorizontal className="text-muted-foreground" aria-hidden />
            </Button>
          </>
        ) : (
          <button
            type="button"
            className="flex w-full min-w-0 items-center gap-2 rounded-lg py-2.5 text-left disabled:opacity-65"
            disabled={item.action.type === 'none' && !item.saved.length}
            onClick={open}
          >
            <span className="min-w-0 flex-1">
              {title}
              {subtitle}
            </span>
            <span className="text-muted-foreground flex shrink-0 items-center gap-1 text-xs">
              {item.saved.some((s) => s.enabled) && <Check className="text-success size-4" aria-hidden />}
              {actionLabel(item)}
              {(item.action.type !== 'none' || item.saved.length > 0) && (
                <ChevronRight className="size-4" aria-hidden />
              )}
            </span>
          </button>
        )}
      </div>
      {error && <p className="text-destructive px-2 pb-2 text-xs">{error}</p>}
    </li>
  )
}

type View = { type: 'directory' } | { type: 'platform'; key: string } | { type: 'setup'; definition: Definition }
export function AddIndexer({
  directory,
  routes,
  exits,
  sources,
  synced,
  done,
  initialKind,
  lock,
  finish,
}: {
  directory: Definition[]
  routes: Record<string, string[]>
  exits: string[]
  sources: Source[]
  synced: boolean
  done: (s: Source) => void
  initialKind: Kind
  lock: (busy: boolean) => void
  finish: (count: number) => void
}) {
  const cache = useQueryClient()
  const [view, setView] = useState<View>({ type: 'directory' })
  const [kind, setKind] = useState(initialKind)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(pageSize)
  const [selected, setSelected] = useState(new Set<string>())
  const [errors, setErrors] = useState(new Map<string, string>())
  const [progress, setProgress] = useState(0)
  const sites = useQuery({
    queryKey: ['cardigann'],
    queryFn: ({ signal }) => request('/cardigann.json', catalog, 'GET', undefined, signal),
  })
  const items = choices(
    [
      ...directory.filter((d) => d.type === 'site').map(definitionRow),
      ...(sites.data?.sites.map((group) => siteRow(group, routes)) ?? []),
    ],
    sources,
  )
  const rows = visible(items, query, kind)
  const chosen = items.filter((item) => selected.has(item.key) && selectable(item))
  const recommended = rows.filter((item) => item.recommended && selectable(item))
  const batch = useMutation({
    mutationFn: async (targets: Choice[]) => {
      const failed = new Map<string, string>()
      await enableBatch(targets, (key, error) => {
        if (error) failed.set(key, error)
        setProgress((n) => n + 1)
      })
      await cache.invalidateQueries({ queryKey: sourcesQuery.queryKey })
      void cache.invalidateQueries({ queryKey: ['tracks'] })
      return failed
    },
    onSuccess: (failed, targets) => {
      setErrors(failed)
      setSelected(new Set(failed.keys()))
      if (!failed.size) finish(targets.length)
      else {
        setQuery('')
        setLimit(pageSize)
      }
    },
    onSettled: () => lock(false),
  })
  function open(item: Choice) {
    const { action, saved } = item
    if (saved.length === 1) return done(saved[0])
    if (action.type === 'signin' || saved.length) return setView({ type: 'platform', key: item.key })
    if (action.type === 'add') setView({ type: 'setup', definition: item.quick ?? action.definition })
  }
  function change(keys: string[], on: boolean) {
    const next = new Set(selected)
    for (const key of keys)
      if (on) next.add(key)
      else next.delete(key)
    setSelected(next)
  }
  const back = () => setView({ type: 'directory' })
  if (view.type === 'setup') {
    const d = view.definition
    return (
      <Setup
        definition={d}
        exits={d.allowedExits ?? (d.type === 'site' && !d.required ? ['direct'] : exits)}
        back={back}
        done={done}
      />
    )
  }
  if (view.type === 'platform') {
    const item = items.find((i) => i.key === view.key)
    if (item) return <Platform item={item} synced={synced} manage={done} back={back} />
  }
  const bt = kind === 'public'
  const busy = batch.isPending
  const allRecommended = recommended.length > 0 && recommended.every((item) => selected.has(item.key))
  const sorted = rows.sort((a, b) => Number(errors.has(b.key)) - Number(errors.has(a.key)))
  return (
    <div className="flex h-[min(40rem,calc(100dvh-5rem))] min-h-0 min-w-0 flex-col gap-3">
      <DialogHeader>
        <DialogTitle>添加索引器</DialogTitle>
      </DialogHeader>
      <fieldset className="bg-muted grid grid-cols-3 gap-1 rounded-lg p-1" aria-label="索引器类型" disabled={busy}>
        {tabs.map(([value, label, Icon]) => (
          <Button
            size="sm"
            variant="ghost"
            key={value}
            className="min-w-0 px-1 max-sm:[&_svg]:hidden text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
            aria-pressed={kind === value}
            onClick={() => {
              setKind(value)
              setQuery('')
              setLimit(pageSize)
            }}
          >
            <Icon aria-hidden />
            {label}
            {value === 'public' && chosen.length > 0 ? ' (' + chosen.length + ')' : ''}
          </Button>
        ))}
      </fieldset>
      <div className="relative">
        <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" aria-hidden />
        <Input
          type="search"
          className="pl-8"
          aria-label={kind === 'music' ? '搜索音乐平台或账号' : '搜索站点'}
          placeholder={kind === 'music' ? '搜索平台或账号' : '搜索站点名称'}
          value={query}
          disabled={busy}
          onChange={(e) => {
            setQuery(e.target.value)
            setLimit(pageSize)
          }}
        />
      </div>
      {kind === 'music' ? (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1" key={query}>
          <MusicDirectory
            platforms={directory.filter((d) => d.type === 'music')}
            sources={sources}
            query={query}
            synced={synced}
            manage={done}
            add={(definition) => setView({ type: 'setup', definition })}
          />
        </div>
      ) : (
        <>
          <div className="text-muted-foreground flex min-h-7 items-center justify-between gap-2 text-xs">
            <span>
              {bt ? '免登录站点可多选' : '按站点要求登录或填写凭据'} · {rows.length}
            </span>
            {bt && recommended.length > 0 && (
              <Button
                size="sm"
                variant="link"
                disabled={busy}
                onClick={() =>
                  change(
                    recommended.map((i) => i.key),
                    !allRecommended,
                  )
                }
              >
                {allRecommended ? '取消推荐选择' : '选中推荐'}（{recommended.length}）
              </Button>
            )}
          </div>
          <fieldset
            disabled={busy}
            className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-1"
            key={kind + query + errors.size}
          >
            {sites.error && <Problem error={sites.error} retry={() => sites.refetch()} />}
            {sites.isPending && <Loading label="正在加载站点…" className="py-4" />}
            <ul className={bt ? 'grid gap-x-3 sm:grid-cols-2' : 'divide-y'} aria-label="索引器目录">
              {sorted.slice(0, limit).map((item) => (
                <DirectoryItem
                  key={item.key}
                  item={item}
                  selected={selected.has(item.key)}
                  toggle={() => change([item.key], !selected.has(item.key))}
                  open={() => open(item)}
                  error={errors.get(item.key)}
                />
              ))}
            </ul>
            {!rows.length && sites.data && <p className="text-muted-foreground py-6 text-center">没有匹配的站点</p>}
            {rows.length > limit && (
              <Button className="w-full" variant="ghost" onClick={() => setLimit(limit + pageSize)}>
                显示更多（还有 {rows.length - limit} 个）
              </Button>
            )}
          </fieldset>
        </>
      )}
      {bt && (
        <DialogFooter className="flex-row items-center justify-between sm:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs" role="status">
            {busy
              ? '正在启用 ' + progress + ' / ' + batch.variables.length
              : errors.size
                ? errors.size + ' 个未启用，可单独配置'
                : '已选 ' + chosen.length + ' 个站点'}
            {!busy && selected.size > 0 && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  setSelected(new Set())
                  setErrors(new Map())
                }}
              >
                清空
              </Button>
            )}
          </div>
          <Button
            disabled={!chosen.length || busy}
            onClick={() => {
              lock(true)
              setProgress(0)
              batch.mutate(chosen)
            }}
          >
            {busy ? '启用中…' : '启用所选' + (chosen.length ? ' (' + chosen.length + ')' : '')}
          </Button>
        </DialogFooter>
      )}
    </div>
  )
}
