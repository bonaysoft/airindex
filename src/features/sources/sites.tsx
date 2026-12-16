import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { accessLabels, catalog, matches, platformId, reasons } from '../../../shared/catalog'
import { type Definition, request } from '../../shared/api'
import { Button, Loading, Problem } from '../../shared/ui'

export function Sites({
  query,
  onlySites,
  choose,
}: {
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
          ? `${sites.length} 个站点 · ${sites.filter((g) => g.some((i) => i.reason === 'supported')).length} 个可添加`
          : '没有匹配的站点。'}
      </small>
      {sites.slice(0, limit).map((group) => {
        const site = group[0]
        return (
          <details key={site.id}>
            <summary style={{ cursor: 'pointer' }}>
              {site.name} · {accessLabels[site.access]}
              <br />
              <small>{reasons[site.reason]}</small>
            </summary>
            {group.map((item, i) => (
              <div key={item.source + item.path}>
                <small>
                  {i === 0 ? '所选版本' : '其他版本'} · {item.source}
                  {item.version ? ` v${item.version}` : ''} · {item.revision.slice(0, 12)}
                  <br />
                  {item.path} · {accessLabels[item.access]} · {reasons[item.reason]}
                  {item.diagnostic && ` · ${item.diagnostic}`}
                </small>
                {item.reason === 'supported' && (
                  <Button
                    onClick={() =>
                      choose({
                        id: platformId(item),
                        name: item.name,
                        type: 'site',
                        qr: false,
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
