import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AudioLines, Globe, Lock, Plus, Search, Settings2 } from 'lucide-react'
import { useState } from 'react'
import { type Source, sourcesQuery, syncsQuery, updateIndexer } from '@/shared/api'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Dialog, DialogContent } from '@/shared/ui/dialog'
import { Empty, Loading, PageHeader, Problem, StatusDot } from '@/shared/ui/feedback'
import { Input } from '@/shared/ui/input'
import { Switch } from '@/shared/ui/switch'
import { trackerKey } from '../../../shared/tracker'
import { AddIndexer } from './add'
import { ManageIndexer } from './manage'
import { accountLabel, exitLabel, health, instanceLabel, type Kind, kindNames, kindOf } from './model'
import { type AddState, type IndexersState, type KindFilter, kinds, writeState } from './state'

export { accountLabel, type Health, health, instanceLabel, kindOf } from './model'
export { type IndexersState, readIndexersState } from './state'

const icons: Record<Kind, typeof AudioLines> = { music: AudioLines, public: Globe, private: Lock }
export function matches(source: Source, kind: KindFilter, q: string) {
  const needle = q.trim().toLowerCase()
  return (
    (!kind || kindOf(source) === kind) &&
    (!needle || `${source.name} ${source.platform} ${source.account ?? ''}`.toLowerCase().includes(needle))
  )
}

export function byPlatform(sources: Source[]) {
  const groups = new Map<string, Source[]>()
  for (const source of sources) {
    const key = trackerKey(source.platform)
    groups.set(key, [...(groups.get(key) ?? []), source])
  }
  return [...groups.entries()].map(([key, members]) => ({ key, members }))
}

function Toggle({ source }: { source: Source }) {
  const cache = useQueryClient()
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => updateIndexer(source.id, enabled),
    onSuccess: () => cache.invalidateQueries({ queryKey: sourcesQuery.queryKey }),
  })
  const enabled = toggle.isPending ? !!toggle.variables : source.enabled
  return (
    <div className="flex items-center gap-2">
      {toggle.error && <span className="text-destructive text-xs">没有保存</span>}
      <Switch
        checked={enabled}
        disabled={toggle.isPending}
        aria-label={`${instanceLabel(source)}：${enabled ? '已启用' : '已停用'}`}
        onCheckedChange={(checked) => toggle.mutate(checked)}
      />
    </div>
  )
}

function Controls({ source, manage }: { source: Source; manage: () => void }) {
  return (
    <>
      <Toggle source={source} />
      <Button variant="ghost" size="icon" aria-label={`设置${instanceLabel(source)}`} onClick={manage}>
        <Settings2 aria-hidden />
      </Button>
    </>
  )
}

function Facts({ source, exits }: { source: Source; exits: string[] }) {
  const state = health(source, exits)
  return (
    <p className="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
      <StatusDot tone={state.tone}>{state.label}</StatusDot>
      <span>{accountLabel(source)}</span>
      <span>出口 {exitLabel(source.exit)}</span>
    </p>
  )
}

function Platform({ members, exits, manage }: { members: Source[]; exits: string[]; manage: (id: string) => void }) {
  const [first] = members
  const kind = kindOf(first)
  const Icon = icons[kind]
  const single = members.length === 1
  return (
    <li className="px-4 py-3" data-disabled={single ? !first.enabled : undefined}>
      <div className="flex items-center gap-3">
        <span className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <strong className="truncate font-medium">{first.name}</strong>
            <Badge variant="outline">{kindNames[kind]}</Badge>
            {!single && (
              <span className="text-muted-foreground text-xs tabular-nums">
                {members.length} 个{kind === 'music' ? '账号' : '实例'}
              </span>
            )}
          </div>
          {single && <Facts source={first} exits={exits} />}
        </div>
        {single && <Controls source={first} manage={() => manage(first.id)} />}
      </div>
      {!single && (
        <ul
          className="mt-2 ml-[1.125rem] grid gap-1 border-l pl-[1.875rem]"
          aria-label={`${first.name}的${members.length}个实例`}
        >
          {members.map((source) => (
            <li key={source.id} className="flex items-center gap-3 py-1" data-disabled={!source.enabled}>
              <div className="min-w-0 flex-1">
                <Facts source={source} exits={exits} />
              </div>
              <Controls source={source} manage={() => manage(source.id)} />
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

export function Indexers({ initial }: { initial: IndexersState }) {
  const [adding, setAdding] = useState<AddState | null>(initial.add)
  const { data, error, refetch } = useQuery({ ...sourcesQuery, refetchOnWindowFocus: !!adding && 'always' })
  const syncs = useQuery({ ...syncsQuery, refetchOnWindowFocus: !!adding && 'always' })
  const cache = useQueryClient()
  const [kind, setKind] = useState(initial.kind)
  const [q, setQ] = useState(initial.q)
  const [open, setOpen] = useState<string | null>(initial.open)
  const [busy, lock] = useState(false)
  const [notice, setNotice] = useState('')
  const show = (id: string | null) => {
    setOpen(id)
    writeState({ open: id ?? '' })
  }
  const refresh = () => cache.invalidateQueries()
  function startAdding() {
    const next: AddState = { kind: kind || 'public', category: '', query: '' }
    setAdding(next)
    writeState({ add: next })
  }
  function stopAdding() {
    setAdding(null)
    writeState({ add: null })
  }
  const selected = data?.sources.find((s) => s.id === open)
  const list = data?.sources.filter((s) => matches(s, kind, q)) ?? []
  return (
    <div className="grid gap-6">
      <PageHeader
        title="索引器"
        description="音乐平台和 BT 站点都在这里，客户端通过同一个地址搜索所有启用的索引器。"
        action={
          <Button
            disabled={!data}
            onClick={() => {
              setNotice('')
              startAdding()
            }}
          >
            <Plus aria-hidden />
            添加索引器
          </Button>
        }
      />
      {notice && (
        <p role="status" className="text-success text-sm">
          {notice}
        </p>
      )}
      {error ? (
        <Problem error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : !data.sources.length ? (
        <Empty title="还没有索引器">
          <p className="text-muted-foreground">添加音乐平台或 BT 站点，或者用浏览器同步自动添加已登录的站点。</p>
          <Button
            onClick={() => {
              setNotice('')
              startAdding()
            }}
          >
            <Plus aria-hidden />
            添加索引器
          </Button>
        </Empty>
      ) : (
        <section className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <fieldset className="flex gap-1" aria-label="按类型筛选">
              {kinds.map((value) => (
                <Button
                  key={value}
                  size="sm"
                  variant={kind === value ? 'secondary' : 'ghost'}
                  aria-pressed={kind === value}
                  onClick={() => {
                    setKind(value)
                    writeState({ kind: value })
                  }}
                >
                  {value ? kindNames[value] : '全部'}
                </Button>
              ))}
            </fieldset>
            <div className="relative ml-auto w-full sm:w-64">
              <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" aria-hidden />
              <Input
                type="search"
                className="pl-8"
                aria-label="按名称筛选"
                placeholder="按名称筛选…"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value)
                  writeState({ q: e.target.value })
                }}
              />
            </div>
          </div>
          {list.length ? (
            <ul className="bg-card divide-y rounded-xl border">
              {byPlatform(list).map(({ key, members }) => (
                <Platform key={key} members={members} exits={data.exits} manage={show} />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground py-8 text-center">没有符合筛选条件的索引器。</p>
          )}
        </section>
      )}
      <Dialog open={!!selected} onOpenChange={(value) => !value && show(null)}>
        <DialogContent className="sm:max-w-lg">
          {selected && (
            <ManageIndexer
              key={selected.id}
              source={selected}
              done={(closed) => {
                if (closed) show(null)
                void refresh()
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!adding && !!data}
        onOpenChange={(value) => {
          if (!busy && !value) stopAdding()
        }}
      >
        <DialogContent
          showCloseButton={!busy}
          className="max-h-[calc(100dvh-2rem)] grid-cols-1 grid-rows-[minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:max-w-4xl"
        >
          {data && adding && (
            <AddIndexer
              directory={data.directory}
              initial={adding}
              lock={lock}
              finish={(count) => {
                stopAdding()
                setNotice('已启用 ' + count + ' 个公开站点')
                setKind('public')
                setQ('')
                writeState({ kind: 'public', q: '' })
              }}
              routes={data.routes}
              exits={data.exits}
              sources={data.sources}
              synced={!!syncs.data?.syncs.length}
              done={(created) => {
                stopAdding()
                void refresh()
                show(created.id)
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
