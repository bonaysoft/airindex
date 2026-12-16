import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { accessLabels, catalog, type Entry, matches, platformId, reasons } from '../../../shared/catalog'
import { type Definition, request } from '../../shared/api'
import { Button, Loading, Problem } from '../../shared/ui'

export function Sites({
  routes,
  query,
  onlySites,
  choose,
}: {
  routes: Record<string, string[]>
  query: string
  onlySites: boolean
  choose: (d: Definition) => void
}) {
  const [access, setAccess] = useState('')
  const [limit, setLimit] = useState(20)
  const { data, error, refetch } = useQuery({
    queryKey: ['cardigann'],
    queryFn: ({ signal }) => request('/cardigann.json', catalog, 'GET', undefined, signal),
  })
  if (error) return <Problem error={error} retry={() => refetch()} />
  if (!data) return <Loading label="正在加载站点…" />
  function ready(item: Entry) {
    return item.reason === 'supported' && (!item.route || !!routes[platformId(item)]?.length)
  }
  function status(item: Entry) {
    if (item.route && !ready(item))
      return '需配置 ' + { http: 'HTTP', local: '内网', i2p: 'I2P' }[item.route] + ' 专用出口'
    if (item.action) return '取种需确认' + { thanks: '致谢', comment: '评论', login: '重新登录' }[item.action]
    if (item.privateHash) return '仅交付磁链 · 需登录'
    return reasons[item.reason]
  }
  const sites = data.sites.filter((group) => matches(group, query, onlySites ? access : ''))
  return (
    <>
      {onlySites && (
        <select
          aria-label="按访问方式筛选"
          value={access}
          onChange={(e) => {
            setAccess(e.target.value)
            setLimit(20)
          }}
        >
          <option value="">全部访问方式</option>
          {Object.entries(accessLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      )}
      <small role="status">
        {sites.length
          ? `${sites.length} 个站点 · ${sites.filter((g) => g.some((i) => ready(i) && !i.browserSync)).length} 个可手动添加 · ${sites.filter((g) => g.some((i) => ready(i) && i.browserSync)).length} 个通过浏览器同步`
          : '没有匹配的站点。'}
      </small>
      {sites.slice(0, limit).map((group) => {
        const site = group[0]
        return (
          <details key={site.id}>
            <summary style={{ cursor: 'pointer' }}>
              {site.name} · {accessLabels[site.access]}
              <br />
              <small>{status(site)}</small>
            </summary>
            {group.map((item, i) => (
              <div key={item.source + item.path}>
                <small>
                  {i === 0 ? '所选版本' : '其他版本'} · {item.source}
                  {item.version ? ` v${item.version}` : ''} · {item.revision.slice(0, 12)}
                  <br />
                  {item.path} · {accessLabels[item.access]} · {status(item)}
                  {item.diagnostic && ` · ${item.diagnostic}`}
                </small>
                {item.route && !ready(item) && <small>请在 TRACKER_ROUTES 为 {item.id} 指定可信隧道。</small>}
                {ready(item) && item.browserSync && <small>在浏览器登录并同步后自动添加</small>}
                {ready(item) && !item.browserSync && (
                  <Button
                    onClick={() =>
                      choose({
                        id: platformId(item),
                        probe: item.probe,
                        action: item.action,
                        route: item.route,
                        allowedExits: item.route ? routes[platformId(item)] : undefined,
                        name: item.name,
                        type: 'site',
                        browserSync: false,
                        importable: false,
                        auth: item.auth,
                        required: !!item.auth,
                        fields: item.fields ?? [],
                        qualities: [],
                      })
                    }
                  >
                    添加 {item.source.split('/')[0]}
                    {item.version ? ' v' + item.version : ''}
                  </Button>
                )}
              </div>
            ))}
          </details>
        )
      })}
      {sites.length > limit && <Button onClick={() => setLimit(limit + 20)}>显示更多站点</Button>}
    </>
  )
}
