import { useMutation, useQuery } from '@tanstack/react-query'
import { LogOut } from 'lucide-react'
import { logout, sourcesQuery } from '@/shared/api'
import { Button } from '@/shared/ui/button'
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Loading, PageHeader, Problem } from '@/shared/ui/feedback'
import { Exits } from './exits'
import { messages } from './messages'
import { BrowserSync } from './sync'

export function Settings({ name }: { name: string }) {
  const t = messages()
  const sources = useQuery(sourcesQuery)
  const leave = useMutation({ mutationFn: logout, onSuccess: () => location.replace('/') })
  return (
    <div className="grid gap-6">
      <PageHeader title={t.title} />
      {sources.error ? (
        <Problem error={sources.error} retry={sources.refetch} />
      ) : !sources.data ? (
        <Loading />
      ) : (
        <BrowserSync exits={sources.data.exits} />
      )}
      <Exits />
      <Card>
        <CardHeader>
          <CardTitle>{t.account}</CardTitle>
          <CardDescription>{t.signedInAs(name)}</CardDescription>
          <CardAction>
            <Button variant="outline" size="sm" disabled={leave.isPending} onClick={() => leave.mutate()}>
              <LogOut aria-hidden />
              {t.signOut}
            </Button>
          </CardAction>
        </CardHeader>
        {leave.error && <Problem error={leave.error} />}
      </Card>
    </div>
  )
}
