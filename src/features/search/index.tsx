import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowRight, Disc3, Download, LoaderCircle, Search } from 'lucide-react'
import { useState } from 'react'
import {
  type Quality,
  quality,
  resolveTrack,
  type Source,
  searchQuery,
  sourcesQuery,
  type Track,
} from '../../shared/api'
import { Button, Loading, Problem, Status } from '../../shared/ui'

function time(ms?: number | null) {
  if (!ms || ms <= 0) return '—'
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}∶${String(seconds % 60).padStart(2, '0')}`
}

const qualities: Record<Quality, string> = { standard: '标准', exhigh: '极高', lossless: '无损', hires: 'Hi-Res' }
function Result({ track, source, selected }: { track: Track; source: string; selected: Quality }) {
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
  if (track.category) {
    const { downloadVolumeFactor: down, uploadVolumeFactor: up } = track
    const stats = [
      down !== undefined && (down === 0 ? '免费下载' : `下载 ×${down}`),
      up !== undefined && (up === 2 ? '双倍上传' : `上传 ×${up}`),
      track.resolution,
      track.published && new Date(track.published).toLocaleDateString(),
      track.size !== undefined &&
        (track.size / 1048576).toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' MiB',
      track.category.length > 0 && '分类 ' + track.category.join(' / '),
      track.seeders !== undefined && '做种 ' + track.seeders,
      track.leechers !== undefined && '下载中 ' + track.leechers,
    ]
      .filter(Boolean)
      .join(' · ')
    return (
      <li className="summary release">
        <Download className="art" aria-hidden />
        <div>
          <strong>
            {track.details ? (
              <a className="text-link" href={track.details} target="_blank" rel="noreferrer">
                {track.title}
              </a>
            ) : (
              track.title
            )}
          </strong>
          <span>{[source, stats].filter(Boolean).join(' · ')}</span>
        </div>
        <a className="btn" href={track.url}>
          {track.requiresAction ? '确认取种' : track.delivery === 'magnet' ? '打开磁力链接' : '下载种子'}
        </a>
      </li>
    )
  }
  return (
    <li className="track">
      <Disc3 className="art" aria-hidden />
      <div>
        <strong>{track.title}</strong>
        <span>{track.artists.join(' / ')}</span>
      </div>
      <span className="album">{track.album ?? '—'}</span>
      <span className="platform">
        {source}
        {track.url && ' · ' + qualities[selected]}
      </span>
      <time>{time(track.durationMs)}</time>
      {track.url ? (
        <Button
          className="icon"
          aria-label={`下载音频 ${track.title}`}
          title={`下载 · ${qualities[selected]}`}
          disabled={download.isPending}
          onClick={() => download.mutate()}
        >
          {download.isPending ? <LoaderCircle className="spin" aria-hidden /> : <Download aria-hidden />}
        </Button>
      ) : (
        <span>暂无授权下载</span>
      )}
      {download.error && <Problem error={download.error} />}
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
  return (
    <section>
      <header className="row">
        <h2>搜索结果 {data && <small>{data.items.length} 条</small>}</h2>
        <a className="text-link" href="/">
          清除搜索
        </a>
      </header>
      {data?.failed.length ? (
        <p role="status">
          {sources
            .filter((s) => data.failed.includes(s.id))
            .map((s) =>
              data.expired.includes(s.id)
                ? s.name + '（请重新登录）'
                : data.tunnelFailures.includes(s.id)
                  ? `${s.name}（隧道不可用，未切换到直连）`
                  : s.name,
            )
            .join('、')}{' '}
          暂时无法搜索，已显示其他索引器的结果。
        </p>
      ) : null}
      {error ? (
        <Problem error={error} retry={refetch} />
      ) : !data || isFetching ? (
        <Loading label="正在搜索…" />
      ) : data.items.length === 0 ? (
        <p className="center">没有找到结果，试试其他关键词。</p>
      ) : (
        <ul className="panel results">
          {data.items.map((track) => (
            <Result
              key={`${track.source}/${track.id}/${selected}`}
              track={track}
              selected={track.qualities.length === 1 ? track.qualities[0] : selected}
              source={sources.find((s) => s.id === track.source)?.name ?? track.source}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

export function SearchPage({ q, initialQuality }: { q: string; initialQuality: Quality }) {
  const [filter, setFilter] = useState(new URL(location.href).searchParams.get('source') ?? '')
  function chooseFilter(value: string) {
    const url = new URL(location.href)
    if (value) url.searchParams.set('source', value)
    else url.searchParams.delete('source')
    history.replaceState(history.state, '', url)
    setFilter(value)
    const available = searchable?.find((s) => s.id === value)?.qualities
    if (available?.length && !available.includes(selected)) changeQuality(available[0])
  }
  const [selected, setSelected] = useState<Quality>(initialQuality)
  function changeQuality(value: string) {
    const current = quality.parse(value)
    const url = new URL(location.href)
    url.searchParams.set('quality', current)
    history.replaceState(history.state, '', url)
    setSelected(current)
  }
  const { data, error, refetch } = useQuery(sourcesQuery)
  const searchable = data?.sources.filter((s) => s.search)
  const includeSites = searchable?.some((s) => s.platform.startsWith('bt:') && (!filter || filter === s.id))
  const available = searchable?.find((s) => s.id === filter)?.qualities ?? quality.options
  if (data && !searchable?.length)
    return (
      <section className="finder sleeve">
        <div className="record" aria-hidden="true" />
        <h1>搜索音乐</h1>
        <p>添加或启用索引器后即可搜索。</p>
        <a className="btn primary" href="/?page=sources">
          管理索引器 <ArrowRight aria-hidden />
        </a>
      </section>
    )
  return (
    <>
      <section className={q ? 'finder compact' : 'finder sleeve'}>
        {!q && <div className="record" aria-hidden="true" />}
        <h1>{includeSites ? '搜索资源' : '搜索音乐'}</h1>
        <search>
          <form action="/" method="get">
            <Search aria-hidden />
            {filter && <input type="hidden" name="source" value={filter} />}
            <input type="hidden" name="quality" value={selected} />
            <input
              type="search"
              name="q"
              aria-label={includeSites ? '关键词' : '歌曲或歌手'}
              placeholder={includeSites ? '输入关键词…' : '输入歌名或歌手…'}
              maxLength={160}
              required
              autoComplete="off"
              defaultValue={q}
            />
            <button type="submit" className="btn primary">
              搜索 <ArrowRight aria-hidden />
            </button>
          </form>
        </search>
        <div className="row search-meta">
          <label>
            索引器
            <select aria-label="索引器" value={filter} onChange={(e) => chooseFilter(e.currentTarget.value)}>
              <option value="">全部索引器</option>
              {searchable?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          {available.length > 0 &&
            searchable?.some((s) => !s.platform.startsWith('bt:') && (!filter || filter === s.id)) && (
              <label>
                音质
                <select name="quality" value={selected} onChange={(e) => changeQuality(e.currentTarget.value)}>
                  {quality.options
                    .filter((v) => available.includes(v))
                    .map((v) => (
                      <option key={v} value={v}>
                        {qualities[v]}
                      </option>
                    ))}
                </select>
              </label>
            )}
        </div>
      </section>
      {error ? (
        <Problem error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : q && searchable?.length ? (
        <Results filter={filter} q={q} sources={data.sources} selected={selected} />
      ) : (
        <section>
          <header className="row">
            <h2>索引器</h2>
            <a className="text-link" href="/?page=sources">
              管理索引器 <ArrowRight aria-hidden />
            </a>
          </header>
          <ul className="panel">
            {searchable?.map((s) => (
              <li key={s.id}>
                <a className="summary" href={`/?page=sources&source=${encodeURIComponent(s.id)}`}>
                  <Disc3 className="art" aria-hidden />
                  <strong>{s.name}</strong>
                  <span className="cap">
                    {s.platform.startsWith('bt:') ? '种子搜索' : s.qualities.length ? '搜索与下载' : '仅搜索'}
                  </span>
                  {s.importable && <Status connected={s.connected} />}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
