import { useMutation, useQuery } from '@tanstack/react-query'
import { Activity, Cloud, ExternalLink, Network } from 'lucide-react'
import { checkExit, exitsQuery } from '@/shared/api'
import { repository } from '@/shared/config'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Loading, Problem } from '@/shared/ui/feedback'

export const exitName = (id: string) => (id === 'direct' ? '直连' : `隧道 ${id}`)

function Exit({ id, used }: { id: string; used: number }) {
  const check = useMutation({ mutationFn: checkExit })
  const Icon = id === 'direct' ? Cloud : Network
  return (
    <li className="flex items-center gap-3 py-3">
      <Icon className="text-muted-foreground size-4" aria-hidden />
      <div className="min-w-0 flex-1">
        <strong className="font-medium">{exitName(id)}</strong>
        <p className="text-muted-foreground text-xs" role="status">
          {check.data
            ? `连接正常 · 地区 ${check.data.region} · 节点 ${check.data.colo}`
            : `${id === 'direct' ? '从 Cloudflare 直接访问' : '从隧道所在的网络访问'} · ${used} 个索引器在用`}
        </p>
        {check.error && <Problem error={check.error} />}
      </div>
      <Button
        variant="outline"
        size="sm"
        disabled={check.isPending}
        aria-label={`测试${exitName(id)}`}
        onClick={() => check.mutate(id)}
      >
        <Activity aria-hidden />
        {check.isPending ? '测试中…' : '测试'}
      </Button>
    </li>
  )
}

export function Exits() {
  const { data, error, refetch } = useQuery(exitsQuery)
  return (
    <Card>
      <CardHeader>
        <CardTitle>网络出口</CardTitle>
        <CardDescription>
          给 Worker 添加名为 EXIT_HOME 的 VPC Network 绑定，刷新后就能看到隧道 home。每个索引器可单独选择出口。
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {error ? (
          <Problem error={error} retry={refetch} />
        ) : !data ? (
          <Loading />
        ) : (
          <ul className="divide-y">
            {data.exits.map((id) => (
              <Exit key={id} id={id} used={data.sources.filter((s) => s.exit === id).length} />
            ))}
          </ul>
        )}
        <a
          className="text-primary inline-flex w-fit items-center gap-1 text-sm hover:underline"
          href={`${repository}#network-exits`}
          target="_blank"
          rel="noreferrer"
        >
          如何添加隧道
          <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </CardContent>
    </Card>
  )
}
