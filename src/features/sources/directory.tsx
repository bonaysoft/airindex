import { useQuery } from '@tanstack/react-query'
import { ExternalLink, Search } from 'lucide-react'
import { useState } from 'react'
import { catalog } from '../../../shared/catalog'
import { type Definition, request, type Source } from '../../shared/api'
import { Button, Loading, Problem } from '../../shared/ui'
import { definitionRow, type Filter, filters, kindLabels, siteRow, visible } from './rows'

const PAGE = 60

export function Picker({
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
  const signIn = rows.some((row) => row.action.type === 'signin')
  return (
    <div className="picker">
      <div className="picker-tools">
        <label className="picker-search">
          <Search aria-hidden />
          <input
            type="search"
            aria-label="搜索站点或音乐平台"
            placeholder="搜索站点或音乐平台…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(PAGE)
            }}
          />
        </label>
        <div className="switch" role="group" aria-label="按类型筛选">
          {filters.map(([value, label]) => (
            <Button
              key={value}
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value)
                setLimit(PAGE)
              }}
            >
              {label}
            </Button>
          ))}
        </div>
        {signIn && (
          <p className="picker-hint">
            {synced
              ? '「去登录」打开站点。在浏览器里登录后，CookieCloud 同步到这里时自动添加。'
              : '标有「浏览器登录」的站点需要先在「浏览器同步」创建同步密钥并配置 CookieCloud 扩展，登录后同步即自动添加。'}
          </p>
        )}
      </div>
      <ul className="picker-list" aria-label="可添加的站点">
        {rows.slice(0, limit).map((row) => (
          <li key={row.key} data-muted={row.action.type === 'none'}>
            <div>
              <strong>{row.name}</strong>
              <span>
                {kindLabels[row.kind]} · {row.note}
                {row.action.type === 'signin' && row.platform && connected.has(row.platform) && ' · 已登录'}
              </span>
            </div>
            {row.action.type === 'signin' && (
              <a className="btn" href={row.action.href} target="_blank" rel="noreferrer">
                去登录
                <ExternalLink aria-hidden />
              </a>
            )}
            {row.action.type === 'add' && (
              <Button
                className="primary"
                onClick={() => row.action.type === 'add' && choose(row.action.definition)}
                aria-label={`添加 ${row.name}`}
              >
                添加
              </Button>
            )}
          </li>
        ))}
      </ul>
      {sites.error && <Problem error={sites.error} retry={() => sites.refetch()} />}
      {!sites.data && !sites.error && <Loading label="正在加载站点…" />}
      {sites.data && !rows.length && <p className="picker-empty">没有匹配的站点或平台。</p>}
      {sites.data && (
        <small className="picker-source">
          站点定义来自{' '}
          {sites.data.releases.map((r) => `${r.source.split('/')[0]} ${r.revision.slice(0, 7)}`).join(' · ')}
        </small>
      )}
      {rows.length > limit && (
        <Button className="picker-more" onClick={() => setLimit(limit + PAGE)}>
          显示更多（还有 {rows.length - limit} 个）
        </Button>
      )}
    </div>
  )
}
