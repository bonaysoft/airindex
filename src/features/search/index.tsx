import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Disc3, Download, Search } from 'lucide-react'
import { type Source, searchQuery, sourcesQuery } from '../../shared/api'
import { Loading, Problem, Status } from '../../shared/ui'

function time(ms?: number | null) {
  if (!ms || ms <= 0) return '—'
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}∶${String(seconds % 60).padStart(2, '0')}`
}

function Results({ q, sources }: { q: string; sources: Source[] }) {
  const { data, error, refetch, isFetching } = useQuery(searchQuery(q))
  return (
    <section>
      <header className="row">
        <h2>搜索结果 {data && <small>{data.items.length} 首</small>}</h2>
        <a className="text-link" href="/">
          清除搜索
        </a>
      </header>
      {error ? (
        <Problem error={error} retry={refetch} />
      ) : !data || isFetching ? (
        <Loading label="正在搜索…" />
      ) : data.items.length === 0 ? (
        <p className="center">没有找到歌曲，试试其他关键词。</p>
      ) : (
        <ul className="panel results">
          {data.items.map((track) => (
            <li className="track" key={`${track.source}/${track.id}`}>
              <Disc3 className="art" aria-hidden />
              <div>
                <strong>{track.title}</strong>
                <span>{track.artists.join(' / ')}</span>
              </div>
              <span className="album">{track.album ?? '—'}</span>
              <span className="platform">{sources.find((s) => s.id === track.source)?.name ?? track.source}</span>
              <time>{time(track.durationMs)}</time>
              <a className="btn icon" aria-label={`下载 ${track.title}`} title="下载" download href={track.url}>
                <Download aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function SearchPage({ q }: { q: string }) {
  const { data, error, refetch } = useQuery(sourcesQuery)
  const searchable = data?.sources.filter((s) => s.search)
  return (
    <>
      <section className={q ? 'finder compact' : 'finder sleeve'}>
        {!q && <div className="record" aria-hidden="true" />}
        <h1>搜索音乐</h1>
        <search>
          <form action="/" method="get">
            <Search aria-hidden />
            <input
              type="search"
              name="q"
              aria-label="歌曲或歌手"
              placeholder="输入歌名或歌手…"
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
        {searchable && (
          <p>
            {searchable.length ? (
              `搜索范围 · ${searchable.map((s) => s.name).join('、')}`
            ) : (
              <a href="/?page=sources">连接支持搜索的音源 →</a>
            )}
          </p>
        )}
      </section>
      {error ? (
        <Problem error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : q && searchable?.length ? (
        <Results q={q} sources={data.sources} />
      ) : (
        <section>
          <header className="row">
            <h2>音乐来源</h2>
            <a className="text-link" href="/?page=sources">
              管理音源 <ArrowRight aria-hidden />
            </a>
          </header>
          <ul className="panel">
            {data.sources.map((s) => (
              <li key={s.id}>
                <a className="summary" href={`/?page=sources&source=${encodeURIComponent(s.id)}`}>
                  <Disc3 className="art" aria-hidden />
                  <strong>{s.name}</strong>
                  <span className="cap">{s.search ? '搜索与下载' : '下载'}</span>
                  <Status connected={s.connected} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
