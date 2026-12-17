import { useMutation, useQuery } from '@tanstack/react-query'
import { Activity, Cloud, ExternalLink, Network } from 'lucide-react'
import { checkExit, exitsQuery } from '@/shared/api'
import { repository } from '@/shared/config'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Loading, Problem } from '@/shared/ui/feedback'
import { messages } from './messages'

export const exitName = (id: string) => (id === 'direct' ? messages().direct : messages().tunnel(id))

function Exit({ id, used }: { id: string; used: number }) {
  const t = messages()
  const check = useMutation({ mutationFn: checkExit })
  const Icon = id === 'direct' ? Cloud : Network
  return (
    <li className="flex items-center gap-3 py-3">
      <Icon className="text-muted-foreground size-4" aria-hidden />
      <div className="min-w-0 flex-1">
        <strong className="font-medium">{exitName(id)}</strong>
        <p className="text-muted-foreground text-xs" role="status">
          {check.data
            ? t.healthy(check.data.region, check.data.colo)
            : `${id === 'direct' ? t.directRoute : t.tunnelRoute} · ${t.inUse(used)}`}
        </p>
        {check.error && <Problem error={check.error} />}
      </div>
      <Button
        variant="outline"
        size="sm"
        disabled={check.isPending}
        aria-label={t.testExit(exitName(id))}
        onClick={() => check.mutate(id)}
      >
        <Activity aria-hidden />
        {check.isPending ? t.testing : t.test}
      </Button>
    </li>
  )
}

export function Exits() {
  const t = messages()
  const { data, error, refetch } = useQuery(exitsQuery)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.exits}</CardTitle>
        <CardDescription>{t.exitsHint}</CardDescription>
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
          {t.addTunnel}
          <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </CardContent>
    </Card>
  )
}
