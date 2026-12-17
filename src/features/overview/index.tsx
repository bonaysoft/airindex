import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CheckCircle2, Circle, ExternalLink } from 'lucide-react'
import { keysQuery, sourcesQuery } from '@/shared/api'
import { brand } from '@/shared/config'
import { instanceLabel } from '@/shared/lib/instance'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { CopyField, Loading, PageHeader, Problem, StatusDot } from '@/shared/ui/feedback'
import { attention, steps } from './model'

function Stat({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <a href={href} className="bg-card hover:bg-accent rounded-xl border p-4 transition-colors">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    </a>
  )
}

export function Overview({ endpoint }: { endpoint: string }) {
  const sources = useQuery(sourcesQuery)
  const keys = useQuery(keysQuery)
  const error = sources.error ?? keys.error
  if (error)
    return (
      <Problem
        error={error}
        retry={() => {
          void sources.refetch()
          void keys.refetch()
        }}
      />
    )
  if (!sources.data || !keys.data) return <Loading />
  const all = sources.data.sources
  const setup = steps(all, keys.data.keys.length)
  const issues = attention(all, sources.data.exits)
  const enabled = all.filter((s) => s.enabled)
  return (
    <div className="grid gap-6">
      <PageHeader title="概览" description="一个 Torznab 地址，搜索所有启用的音乐平台和 BT 站点。" />
      {setup && (
        <Card>
          <CardHeader>
            <CardTitle>开始使用</CardTitle>
            <CardDescription>完成这三步，媒体客户端就能通过 {brand} 搜索和下载。</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="grid gap-1">
              {setup.map((step) => (
                <li key={step.id}>
                  <a
                    href={step.href}
                    className="hover:bg-accent flex items-center gap-3 rounded-lg px-2 py-2 transition-colors"
                  >
                    {step.done ? (
                      <CheckCircle2 className="text-success size-5" aria-label="已完成" />
                    ) : (
                      <Circle className="text-muted-foreground size-5" aria-label="未完成" />
                    )}
                    <span className={step.done ? 'text-muted-foreground line-through' : ''}>{step.title}</span>
                    <ArrowRight className="text-muted-foreground ml-auto size-4" aria-hidden />
                  </a>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="启用的索引器" value={enabled.length} href="/?page=indexers" />
        <Stat
          label="音乐平台"
          value={enabled.filter((s) => !s.platform.startsWith('bt:')).length}
          href="/?page=indexers&kind=music"
        />
        <Stat
          label="BT 站点"
          value={enabled.filter((s) => s.platform.startsWith('bt:')).length}
          href="/?page=indexers"
        />
        <Stat label="客户端密钥" value={keys.data.keys.length} href="/?page=clients" />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>需要处理</CardTitle>
          <CardDescription>
            {issues.length ? '这些索引器已启用，但现在搜不到结果。' : '所有启用的索引器都能正常搜索。'}
          </CardDescription>
        </CardHeader>
        {issues.length > 0 && (
          <CardContent>
            <ul className="divide-y">
              {issues.map(({ source, health }) => (
                <li key={source.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <strong className="font-medium">{instanceLabel(source)}</strong>
                  <StatusDot tone={health.tone}>{health.label}</StatusDot>
                  {health.fix && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="ml-auto"
                      nativeButton={false}
                      render={
                        health.fix.href ? (
                          <a href={health.fix.href} target="_blank" rel="noreferrer">
                            {health.fix.label}
                            <ExternalLink aria-hidden />
                          </a>
                        ) : (
                          <a href={`/?page=indexers&id=${encodeURIComponent(source.id)}`}>{health.fix.label}</a>
                        )
                      }
                    />
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        )}
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Torznab 地址</CardTitle>
          <CardDescription>
            在 Lidarr、Sonarr、Radarr 或 Prowlarr 里添加 Torznab 索引器时填这个地址。
            <a href="/?page=clients" className="text-primary ml-1 hover:underline">
              查看各客户端的填法
            </a>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CopyField label="Torznab 地址" value={endpoint} />
        </CardContent>
      </Card>
    </div>
  )
}
