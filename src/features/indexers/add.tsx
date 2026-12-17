import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AudioLines, ChevronRight, Globe, Lock, Search, SlidersHorizontal } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { type Definition, request, type Source, sourcesQuery } from '@/shared/api'
import { cn } from '@/shared/lib/utils'
import { Button } from '@/shared/ui/button'
import { DialogDescription, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { Loading, Problem } from '@/shared/ui/feedback'
import { Input } from '@/shared/ui/input'
import { catalog, category as categoryEnum } from '../../../shared/catalog'
import { type Choice, choices, enableBatch, selectable } from './choices'
import { Monogram, RowText, rowClass, Section, SyncNotice } from './directory'
import type { Kind } from './model'
import { MusicDirectory } from './music'
import { Platform } from './platform'
import { type About, categoryNames, definitionRow, facts, siteRow, visible } from './rows'
import { Setup } from './setup'
import { type AddState, writeState } from './state'

const tabs = [
  { kind: 'public', label: '公开 BT', hint: '免登录，可多选', Icon: Globe },
  { kind: 'private', label: '私有 PT', hint: '需要账号或凭据', Icon: Lock },
  { kind: 'music', label: '音乐', hint: '平台与账号', Icon: AudioLines },
] as const
const pageSize = 50
const sectionNotes = new Set(['CookieCloud 同步', '手动填写凭据', '无需登录'])

type GroupKey = 'failed' | 'recommended' | 'saved' | 'open' | 'sync' | 'setup' | 'unavailable'
const groups: { key: GroupKey; title: string; hint?: string }[] = [
  { key: 'failed', title: '未能启用', hint: '测试没有搜到结果。保留选中可再试一次，或单独配置测试关键词和出口。' },
  { key: 'recommended', title: '推荐', hint: '内容覆盖面广、可直接访问，勾选后一起启用。' },
  { key: 'saved', title: '已添加' },
  { key: 'open', title: '免登录站点' },
  { key: 'sync', title: '浏览器同步' },
  { key: 'setup', title: '填写凭据' },
  { key: 'unavailable', title: '暂不可用', hint: '这些站点需要专用网络出口，或当前无法接入。' },
]
function groupOf(item: Choice, errors: Map<string, string>): GroupKey {
  if (errors.has(item.key)) return 'failed'
  if (item.saved.length && !selectable(item)) return 'saved'
  if (item.recommended) return 'recommended'
  if (selectable(item)) return 'open'
  if (item.action.type === 'signin') return 'sync'
  if (item.action.type === 'add') return 'setup'
  return 'unavailable'
}

function subtitle(item: Choice, disabled: boolean) {
  const parts = [
    item.about && facts(item.about),
    sectionNotes.has(item.note) ? '' : item.note,
    disabled ? '已停用' : '',
  ]
  return parts.filter(Boolean).join(' · ') || undefined
}

function status(item: Choice) {
  if (item.saved.length) return item.saved.some((s) => s.enabled) ? '已启用' : '已停用'
  if (item.action.type === 'signin') return '连接'
  if (item.action.type === 'add') return '配置'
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
  const enabled = item.saved.some((s) => s.enabled)
  if (selectable(item))
    return (
      <li className="group/row relative min-w-0">
        <label
          className={cn(
            rowClass,
            'cursor-pointer pr-12 has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
            selected && 'bg-primary/6 hover:bg-primary/10',
          )}
        >
          <input type="checkbox" className="sr-only" aria-label={item.name} checked={selected} onChange={toggle} />
          <Monogram name={item.name} selected={selected} />
          <RowText
            name={item.name}
            note={error ?? subtitle(item, item.saved.length > 0)}
            tone={error ? 'error' : undefined}
          />
        </label>
        <Button
          size="icon-sm"
          variant="ghost"
          className="text-muted-foreground absolute top-1/2 right-2 -translate-y-1/2 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/row:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100"
          aria-label={'单独配置 ' + item.name}
          title="单独配置"
          onClick={open}
        >
          <SlidersHorizontal aria-hidden />
        </Button>
      </li>
    )
  const unavailable = item.action.type === 'none' && !item.saved.length
  return (
    <li className="min-w-0">
      <button
        type="button"
        className={cn(rowClass, 'group/item disabled:hover:bg-transparent')}
        disabled={unavailable}
        onClick={open}
      >
        <Monogram name={item.name} enabled={enabled} className={cn(unavailable && 'opacity-50')} />
        <RowText name={item.name} note={subtitle(item, false)} />
        {!unavailable && (
          <span
            className={cn(
              'flex shrink-0 items-center gap-0.5 text-xs',
              enabled
                ? 'text-success'
                : item.saved.length
                  ? 'text-muted-foreground'
                  : 'text-muted-foreground group-hover/item:text-primary',
            )}
          >
            {status(item)}
            <ChevronRight className="text-muted-foreground size-4" aria-hidden />
          </span>
        )}
      </button>
    </li>
  )
}

type View =
  | { type: 'directory' }
  | { type: 'platform'; key: string }
  | { type: 'setup'; definition: Definition; about?: About }
export function AddIndexer({
  directory,
  routes,
  exits,
  sources,
  synced,
  done,
  initial,
  lock,
  finish,
}: {
  directory: Definition[]
  routes: Record<string, string[]>
  exits: string[]
  sources: Source[]
  synced: boolean
  done: (s: Source) => void
  initial: AddState
  lock: (busy: boolean) => void
  finish: (count: number) => void
}) {
  const cache = useQueryClient()
  const [view, setView] = useState<View>({ type: 'directory' })
  const [kind, setKind] = useState(initial.kind)
  const [query, setQuery] = useState(initial.query)
  const [category, setCategory] = useState(initial.category)
  useEffect(() => writeState({ add: { kind, category, query } }), [kind, category, query])
  const [limit, setLimit] = useState(pageSize)
  const [selected, setSelected] = useState(new Set<string>())
  const [errors, setErrors] = useState(new Map<string, string>())
  const [progress, setProgress] = useState(0)
  const sites = useQuery({
    queryKey: ['cardigann'],
    queryFn: ({ signal }) => request('/cardigann.json', catalog, 'GET', undefined, signal),
  })
  const music = directory.filter((d) => d.type === 'music')
  const items = choices(
    [
      ...directory.filter((d) => d.type === 'site').map(definitionRow),
      ...(sites.data?.sites.map((group) => siteRow(group, routes)) ?? []),
    ],
    sources,
  )
  const counts: Record<Kind, number | undefined> = {
    public: sites.data && visible(items, '', 'public').length,
    private: sites.data && visible(items, '', 'private').length,
    music: music.length,
  }
  const matching = visible(items, query, kind)
  const rows = visible(items, query, kind, category || undefined)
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
        setKind('public')
        setQuery('')
        setLimit(pageSize)
      }
    },
    onSettled: () => lock(false),
  })
  const busy = batch.isPending
  function open(item: Choice) {
    const { action, saved } = item
    if (saved.length === 1) return done(saved[0])
    if (action.type === 'signin' || saved.length) return setView({ type: 'platform', key: item.key })
    if (action.type === 'add')
      setView({ type: 'setup', definition: item.quick ?? action.definition, about: item.about })
  }
  function change(keys: string[], on: boolean) {
    const next = new Set(selected)
    for (const key of keys)
      if (on) next.add(key)
      else next.delete(key)
    setSelected(next)
  }
  function pick(next: Kind) {
    setView({ type: 'directory' })
    setKind(next)
    setQuery('')
    setCategory('')
    setLimit(pageSize)
  }
  const back = () => setView({ type: 'directory' })
  const order = groups.map((g) => g.key)
  const sorted = rows
    .map((item) => ({ item, group: groupOf(item, errors) }))
    .sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.item.rank - b.item.rank)
  const shown = sorted.slice(0, limit)
  const allRecommended = recommended.length > 0 && recommended.every((item) => selected.has(item.key))

  let pane: ReactNode
  if (view.type === 'setup') {
    const d = view.definition
    pane = (
      <Setup
        definition={d}
        about={view.about}
        exits={d.allowedExits ?? (d.type === 'site' && !d.required ? ['direct'] : exits)}
        back={back}
        done={done}
      />
    )
  } else if (view.type === 'platform' && items.some((i) => i.key === view.key)) {
    const item = items.find((i) => i.key === view.key)!
    pane = <Platform item={item} synced={synced} manage={done} back={back} />
  } else
    pane = (
      <>
        <div className="border-b p-3">
          <div className="relative">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              aria-hidden
            />
            <Input
              type="search"
              className="h-9 pl-9"
              aria-label={kind === 'music' ? '搜索音乐平台或账号' : '搜索站点'}
              placeholder={
                kind === 'music'
                  ? '搜索平台或账号'
                  : `在 ${counts[kind] ?? ''} 个${kind === 'public' ? '公开' : '私有'}站点中搜索`
              }
              value={query}
              disabled={busy}
              onChange={(e) => {
                setQuery(e.target.value)
                setLimit(pageSize)
              }}
            />
          </div>
          {kind !== 'music' && (
            <fieldset
              aria-label="按资源分类筛选"
              disabled={busy}
              className="-mx-3 mt-2 flex gap-1 overflow-x-auto px-3 [scrollbar-width:none]"
            >
              {(['', ...categoryEnum.options] as const).map((value) => {
                const count = value
                  ? matching.filter((row) => row.about?.categories.includes(value)).length
                  : matching.length
                if (value && !count) return null
                return (
                  <Button
                    key={value || 'all'}
                    size="xs"
                    variant={category === value ? 'secondary' : 'ghost'}
                    aria-pressed={category === value}
                    className="text-muted-foreground aria-pressed:text-foreground shrink-0"
                    onClick={() => {
                      setCategory(value)
                      setLimit(pageSize)
                    }}
                  >
                    {value ? categoryNames[value] : '全部'}
                    <span className="tabular-nums opacity-60">{count}</span>
                  </Button>
                )
              })}
            </fieldset>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2" key={kind + query + category}>
          {kind === 'music' ? (
            <MusicDirectory
              platforms={music}
              sources={sources}
              query={query}
              synced={synced}
              manage={done}
              add={(definition) => setView({ type: 'setup', definition })}
            />
          ) : (
            <fieldset disabled={busy} className="min-w-0" aria-label="索引器目录">
              {sites.error && (
                <div className="p-3">
                  <Problem error={sites.error} retry={() => sites.refetch()} />
                </div>
              )}
              {sites.isPending && <Loading label="正在加载站点…" />}
              {groups.map((g) => {
                const list = shown.filter((row) => row.group === g.key)
                if (!list.length) return null
                const total = sorted.filter((row) => row.group === g.key).length
                return (
                  <Section
                    key={g.key}
                    title={g.title}
                    count={total}
                    hint={g.key === 'sync' ? <SyncNotice synced={synced} /> : g.hint}
                    action={
                      g.key === 'recommended' &&
                      recommended.length > 0 && (
                        <Button
                          size="xs"
                          variant="ghost"
                          className="text-primary"
                          onClick={() =>
                            change(
                              recommended.map((i) => i.key),
                              !allRecommended,
                            )
                          }
                        >
                          {allRecommended ? '取消选中推荐' : '选中推荐'}
                        </Button>
                      )
                    }
                  >
                    <ul className="grid gap-0.5">
                      {list.map(({ item }) => (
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
                  </Section>
                )
              })}
              {!rows.length && sites.data && (
                <div className="text-muted-foreground grid place-items-center gap-1 py-16 text-center">
                  <Search className="size-5 opacity-60" aria-hidden />
                  <p>{query.trim() ? `没有找到「${query.trim()}」` : '没有匹配的站点'}</p>
                  <p className="text-xs">换个名称试试，或切换到其他类型。</p>
                </div>
              )}
              {rows.length > limit && (
                <Button className="mt-1 w-full" variant="ghost" onClick={() => setLimit(limit + pageSize)}>
                  显示更多（还有 {rows.length - limit} 个）
                </Button>
              )}
            </fieldset>
          )}
        </div>
      </>
    )

  const tray = view.type === 'directory' && (kind === 'public' || chosen.length > 0 || busy)
  return (
    <div className="flex h-[min(44rem,calc(100dvh-2rem))] min-h-0 min-w-0 flex-col">
      <DialogHeader className="gap-1 border-b px-5 py-4 pr-12">
        <DialogTitle>添加索引器</DialogTitle>
        <DialogDescription>选择类型，找到站点或平台后接入。启用后客户端即可通过 Torznab 搜索。</DialogDescription>
      </DialogHeader>
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <nav
          aria-label="索引器类型"
          className="bg-muted/40 flex shrink-0 gap-1 border-b p-2 sm:w-52 sm:flex-col sm:border-r sm:border-b-0 sm:p-3"
        >
          {tabs.map(({ kind: value, label, hint, Icon }) => {
            const active = kind === value
            const picked = value === 'public' && chosen.length > 0
            return (
              <button
                type="button"
                key={value}
                aria-pressed={active}
                disabled={busy}
                onClick={() => pick(value)}
                className={cn(
                  'flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 sm:flex-none',
                  active
                    ? 'bg-background text-foreground shadow-sm ring-1 ring-foreground/5'
                    : 'text-muted-foreground hover:bg-background/60 hover:text-foreground',
                )}
              >
                <Icon className={cn('size-4 shrink-0', active && 'text-primary')} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{label}</span>
                  <span className="text-muted-foreground hidden truncate text-xs sm:block">{hint}</span>
                </span>
                <span
                  className={cn(
                    'hidden shrink-0 rounded-md px-1.5 text-xs tabular-nums sm:inline',
                    picked ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
                  )}
                >
                  {picked ? chosen.length : counts[value]}
                </span>
              </button>
            )
          })}
        </nav>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{pane}</div>
      </div>
      {tray && (
        <div className="bg-muted/40 flex items-center justify-between gap-3 border-t px-5 py-3">
          <div className="text-muted-foreground flex min-w-0 items-center gap-1 text-sm" role="status">
            {busy ? (
              <span className="flex items-center gap-2">
                <span className="bg-border relative h-1.5 w-24 overflow-hidden rounded-full">
                  <span
                    className="bg-primary absolute inset-y-0 left-0 rounded-full transition-[width]"
                    style={{ width: `${(progress / Math.max(batch.variables.length, 1)) * 100}%` }}
                  />
                </span>
                <span className="tabular-nums">
                  正在测试并启用 {progress} / {batch.variables.length}
                </span>
              </span>
            ) : errors.size ? (
              <span>{errors.size} 个站点未能启用</span>
            ) : chosen.length ? (
              <span>
                已选 <span className="text-foreground font-medium tabular-nums">{chosen.length}</span> 个站点
              </span>
            ) : (
              <span>勾选免登录站点，一次启用多个</span>
            )}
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
            {busy ? '启用中…' : '启用所选' + (chosen.length ? `（${chosen.length}）` : '')}
          </Button>
        </div>
      )}
    </div>
  )
}
