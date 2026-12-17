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
import { AddIndexer } from './add'
import { ManageIndexer } from './manage'
import { accountLabel, exitLabel, health, type Kind, kindNames, kindOf } from './model'

export { accountLabel, type Health, health, kindOf } from './model'

const icons: Record<Kind, typeof AudioLines> = { music: AudioLines, public: Globe, private: Lock }
const kinds = ['', 'music', 'public', 'private'] as const
type KindFilter = (typeof kinds)[number]

export type IndexersState = { kind: KindFilter; q: string; open: string | null }

export function readIndexersState(params: URLSearchParams): IndexersState {
  const kind = params.get('kind')
  return {
    kind: kinds.find((k) => k === kind) ?? '',
    q: params.get('q')?.slice(0, 80) ?? '',
    open: params.get('id'),
  }
}

function writeState(next: Partial<IndexersState>) {
  const url = new URL(location.href)
  for (const [key, value] of Object.entries({ kind: next.kind, q: next.q, id: next.open })) {
    if (value === undefined) continue
    if (value) url.searchParams.set(key, value)
    else url.searchParams.delete(key)
  }
  history.replaceState(history.state, '', url)
}

export function matches(source: Source, kind: KindFilter, q: string) {
  const needle = q.trim().toLowerCase()
  return (
    (!kind || kindOf(source) === kind) &&
    (!needle || `${source.name} ${source.platform}`.toLowerCase().includes(needle))
  )
}

function Toggle({ source }: { source: Source }) {
  const cache = useQueryClient()
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => updateIndexer(source.id, source.name, enabled),
    onSuccess: () => cache.invalidateQueries({ queryKey: sourcesQuery.queryKey }),
  })
  const enabled = toggle.isPending ? !!toggle.variables : source.enabled
  return (
    <div className="flex items-center gap-2">
      {toggle.error && <span className="text-destructive text-xs">没有保存</span>}
      <Switch
        checked={enabled}
        disabled={toggle.isPending}
        aria-label={`${source.name}：${enabled ? '已启用' : '已停用'}`}
        onCheckedChange={(checked) => toggle.mutate(checked)}
      />
    </div>
  )
}

function Row({ source, exits, manage }: { source: Source; exits: string[]; manage: () => void }) {
  const kind = kindOf(source)
  const Icon = icons[kind]
  const state = health(source, exits)
  return (
    <li className="flex items-center gap-3 px-4 py-3" data-disabled={!source.enabled}>
      <span className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg">
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <strong className="truncate font-medium">{source.name}</strong>
          <Badge variant="outline">{kindNames[kind]}</Badge>
        </div>
        <p className="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
          <StatusDot tone={state.tone}>{state.label}</StatusDot>
          <span>{accountLabel(source)}</span>
          <span>出口 {exitLabel(source.exit)}</span>
        </p>
      </div>
      <Toggle source={source} />
      <Button variant="ghost" size="icon" aria-label={`设置${source.name}`} onClick={manage}>
        <Settings2 aria-hidden />
      </Button>
    </li>
  )
}

export function Indexers({ initial }: { initial: IndexersState }) {
  const [adding, setAdding] = useState(false)
  const { data, error, refetch } = useQuery({ ...sourcesQuery, refetchOnWindowFocus: adding && 'always' })
  const syncs = useQuery({ ...syncsQuery, refetchOnWindowFocus: adding && 'always' })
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
              setAdding(true)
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
              setAdding(true)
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
              {list.map((s) => (
                <Row key={s.id} source={s} exits={data.exits} manage={() => show(s.id)} />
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
        open={adding && !!data}
        onOpenChange={(value) => {
          if (!busy) setAdding(value)
        }}
      >
        <DialogContent
          showCloseButton={!busy}
          className="max-h-[calc(100dvh-2rem)] grid-cols-1 grid-rows-[minmax(0,1fr)] sm:max-w-2xl"
        >
          {data && adding && (
            <AddIndexer
              directory={data.directory}
              initialKind={kind || 'public'}
              lock={lock}
              finish={(count) => {
                setAdding(false)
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
                setAdding(false)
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
