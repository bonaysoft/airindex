import { useMutation, useQuery } from '@tanstack/react-query'
import { AudioLines, Download, LoaderCircle, Magnet, Search as SearchIcon } from 'lucide-react'
import { useState } from 'react'
import { type Quality, quality, resolveTrack, type Source, searchQuery, sourcesQuery, type Track } from '@/shared/api'
import { instanceLabel } from '@/shared/lib/instance'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Empty, Loading, PageHeader, Problem } from '@/shared/ui/feedback'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'

const qualities: Record<Quality, string> = { standard: '标准', exhigh: '极高', lossless: '无损', hires: 'Hi-Res' }

function duration(ms?: number | null) {
  if (!ms || ms <= 0) return null
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function releaseFacts(track: Track) {
  const { downloadVolumeFactor: down, uploadVolumeFactor: up } = track
  return [
    track.size !== undefined && `${(track.size / 1048576).toLocaleString(undefined, { maximumFractionDigits: 1 })} MiB`,
    track.seeders !== undefined && `做种 ${track.seeders}`,
    track.leechers !== undefined && `下载 ${track.leechers}`,
    down === 0 && '免费',
    up === 2 && '双倍上传',
    track.resolution,
    track.published && new Date(track.published).toLocaleDateString('zh-CN'),
  ].filter((fact): fact is string => !!fact)
}

function Release({ track, source }: { track: Track; source: string }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Magnet className="text-muted-foreground size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <strong className="block truncate font-medium">
          {track.details ? (
            <a className="hover:underline" href={track.details} target="_blank" rel="noreferrer">
              {track.title}
            </a>
          ) : (
            track.title
          )}
        </strong>
        <p className="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
          <span>{source}</span>
          {releaseFacts(track).map((fact) => (
            <span key={fact}>{fact}</span>
          ))}
        </p>
      </div>
      {track.url && (
        <Button
          variant="outline"
          size="sm"
          nativeButton={false}
          render={
            <a href={track.url}>
              {track.requiresAction ? '确认后取种' : track.delivery === 'magnet' ? '磁力链接' : '种子'}
            </a>
          }
        />
      )}
    </li>
  )
}

function Recording({ track, source, selected }: { track: Track; source: string; selected: Quality }) {
  const download = useMutation({
    mutationFn: () => resolveTrack(track, selected),
    gcTime: 0,
    onSuccess: ({ url }) => {
      const link = document.createElement('a')
      link.href = url
      link.download = ''
      link.click()
    },
  })
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <AudioLines className="text-muted-foreground size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <strong className="block truncate font-medium">{track.title}</strong>
        <p className="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
          <span>{source}</span>
          <span>{track.artists.join(' / ')}</span>
          {track.album && <span>{track.album}</span>}
          {duration(track.durationMs) && <span className="tabular-nums">{duration(track.durationMs)}</span>}
        </p>
      </div>
      {track.url ? (
        <>
          <Badge variant="secondary">{qualities[selected]}</Badge>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={`下载 ${track.title}`}
            disabled={download.isPending}
            onClick={() => download.mutate()}
          >
            {download.isPending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Download aria-hidden />}
          </Button>
        </>
      ) : (
        <span className="text-muted-foreground text-xs">暂无可下载的文件</span>
      )}
      {download.error && (
        <div className="basis-full">
          <Problem error={download.error} />
        </div>
      )}
    </li>
  )
}

function Results({
  q,
  sources,
  selected,
  filter,
}: {
  q: string
  sources: Source[]
  selected: Quality
  filter: string
}) {
  const { data, error, refetch, isFetching } = useQuery(searchQuery(q, filter))
  const name = (id: string) => {
    const source = sources.find((s) => s.id === id)
    return source ? instanceLabel(source) : id
  }
  if (error) return <Problem error={error} retry={refetch} />
  if (!data || isFetching) return <Loading label="正在搜索…" />
  return (
    <section className="grid gap-3">
      <p className="text-muted-foreground text-xs">{data.items.length} 条结果</p>
      {data.failed.length > 0 && (
        <p role="status" className="text-warning text-xs">
          {data.failed
            .map((id) =>
              data.expired.includes(id)
                ? `${name(id)}（需要重新登录）`
                : data.tunnelFailures.includes(id)
                  ? `${name(id)}（隧道不可用）`
                  : name(id),
            )
            .join('、')}{' '}
          这次没有返回结果，下面是其他索引器的结果。
        </p>
      )}
      {data.items.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center">没有找到结果，换个关键词试试。</p>
      ) : (
        <ul className="bg-card divide-y rounded-xl border">
          {data.items.map((track) =>
            track.category ? (
              <Release key={`${track.source}/${track.id}`} track={track} source={name(track.source)} />
            ) : (
              <Recording
                key={`${track.source}/${track.id}/${selected}`}
                track={track}
                source={name(track.source)}
                selected={track.qualities.length === 1 ? track.qualities[0] : selected}
              />
            ),
          )}
        </ul>
      )}
    </section>
  )
}

function replaceParam(key: string, value: string) {
  const url = new URL(location.href)
  if (value) url.searchParams.set(key, value)
  else url.searchParams.delete(key)
  history.replaceState(history.state, '', url)
}

export function SearchPage({
  q,
  initialSource,
  initialQuality,
}: {
  q: string
  initialSource: string
  initialQuality: Quality
}) {
  const [filter, setFilter] = useState(initialSource)
  const [selected, setSelected] = useState<Quality>(initialQuality)
  const { data, error, refetch } = useQuery(sourcesQuery)
  const searchable = data?.sources.filter((s) => s.search) ?? []
  const scoped = searchable.filter((s) => !filter || s.id === filter)
  const music = scoped.filter((s) => !s.platform.startsWith('bt:'))
  const offered = quality.options.filter((v) => music.some((s) => s.qualities.includes(v)))
  function changeQuality(value: string) {
    const next = quality.parse(value)
    replaceParam('quality', next)
    setSelected(next)
  }
  return (
    <div className="grid gap-6">
      <PageHeader title="搜索" description="在所有启用的索引器里搜索，结果和客户端看到的一样。" />
      {error ? (
        <Problem error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : !searchable.length ? (
        <Empty title="没有可以搜索的索引器">
          <Button nativeButton={false} render={<a href="/?page=indexers">去添加索引器</a>} />
        </Empty>
      ) : (
        <>
          <search className="grid gap-3">
            <form action="/" method="get" className="flex gap-2">
              <input type="hidden" name="page" value="search" />
              {filter && <input type="hidden" name="source" value={filter} />}
              <input type="hidden" name="quality" value={selected} />
              <div className="relative flex-1">
                <SearchIcon
                  className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2"
                  aria-hidden
                />
                <Input
                  type="search"
                  name="q"
                  className="h-10 pl-9"
                  aria-label="关键词"
                  placeholder="歌名、歌手、电影或剧集…"
                  maxLength={160}
                  required
                  autoComplete="off"
                  defaultValue={q}
                />
              </div>
              <Button type="submit" size="lg">
                搜索
              </Button>
            </form>
            <div className="flex flex-wrap gap-4">
              <div className="flex items-center gap-2">
                <Label htmlFor="search-indexer" className="text-muted-foreground font-normal">
                  索引器
                </Label>
                <NativeSelect
                  id="search-indexer"
                  size="sm"
                  value={filter}
                  onChange={(e) => {
                    replaceParam('source', e.currentTarget.value)
                    setFilter(e.currentTarget.value)
                  }}
                >
                  <NativeSelectOption value="">全部</NativeSelectOption>
                  {searchable.map((s) => (
                    <NativeSelectOption key={s.id} value={s.id}>
                      {instanceLabel(s)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              {offered.length > 0 && (
                <div className="flex items-center gap-2">
                  <Label htmlFor="search-quality" className="text-muted-foreground font-normal">
                    音质
                  </Label>
                  <NativeSelect
                    id="search-quality"
                    size="sm"
                    value={offered.includes(selected) ? selected : offered[0]}
                    onChange={(e) => changeQuality(e.currentTarget.value)}
                  >
                    {offered.map((v) => (
                      <NativeSelectOption key={v} value={v}>
                        {qualities[v]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
              )}
            </div>
          </search>
          {q && (
            <Results
              filter={filter}
              q={q}
              sources={data.sources}
              selected={offered.includes(selected) ? selected : (offered[0] ?? selected)}
            />
          )}
        </>
      )}
    </div>
  )
}
