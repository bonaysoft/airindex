import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Cookie, Plus } from 'lucide-react'
import { useState } from 'react'
import { type CookieSync, createSync, removeSync, syncsQuery } from '@/shared/api'
import { formatDateTime } from '@/shared/i18n'
import { Button } from '@/shared/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { CopyField, Loading, Problem } from '@/shared/ui/feedback'
import { Label } from '@/shared/ui/label'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'
import { exitName } from './exits'
import { messages } from './messages'

export function BrowserSync({ exits }: { exits: string[] }) {
  const t = messages()
  const cache = useQueryClient()
  const list = useQuery(syncsQuery)
  const [choosing, setChoosing] = useState(false)
  const [exit, setExit] = useState('direct')
  const [removing, setRemoving] = useState<CookieSync>()
  const refresh = () => void cache.invalidateQueries()
  const create = useMutation({ mutationFn: createSync, gcTime: 0, onSuccess: refresh })
  const remove = useMutation({
    mutationFn: removeSync,
    onSuccess: () => {
      setRemoving(undefined)
      refresh()
    },
  })
  const finish = () => {
    setChoosing(false)
    create.reset()
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.sync}</CardTitle>
        <CardDescription>{t.syncHint}</CardDescription>
        <CardAction>
          <Button
            variant="outline"
            size="sm"
            disabled={!list.data}
            onClick={() => {
              create.reset()
              setExit('direct')
              setChoosing(true)
            }}
          >
            <Plus aria-hidden />
            {t.createSync}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-3">
        {list.error ? (
          <Problem error={list.error} retry={list.refetch} />
        ) : !list.data ? (
          <Loading />
        ) : (
          <>
            <div className="grid gap-2">
              <p className="text-sm font-medium">{t.server}</p>
              <CopyField label={t.cookieCloudServer} value={list.data.endpoint} />
            </div>
            {list.data.syncs.length > 0 && (
              <ul className="divide-y">
                {list.data.syncs.map((sync) => (
                  <li key={sync.id} className="flex items-center gap-3 py-3">
                    <Cookie className="text-muted-foreground size-4" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <strong className="font-mono text-sm font-medium">{sync.id}</strong>
                      <p className="text-muted-foreground text-xs">
                        {exitName(sync.exit)} ·{' '}
                        {sync.syncedAt ? t.syncedAt(formatDateTime(sync.syncedAt)) : t.neverSynced} ·{' '}
                        {t.indexers(sync.indexers)}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        remove.reset()
                        setRemoving(sync)
                      }}
                    >
                      {t.delete}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>
      <Dialog open={choosing} onOpenChange={(open) => !open && !create.isPending && finish()}>
        <DialogContent>
          {create.data ? (
            <>
              <DialogHeader>
                <DialogTitle>{t.syncCreated}</DialogTitle>
                <DialogDescription>{t.syncCreatedHint}</DialogDescription>
              </DialogHeader>
              <div className="grid gap-3">
                <div className="grid gap-2">
                  <p className="text-sm font-medium">{t.server}</p>
                  <CopyField label={t.server} value={create.data.endpoint} />
                </div>
                <div className="grid gap-2">
                  <p className="text-sm font-medium">{t.userKey}</p>
                  <CopyField label={t.userKeyLabel} value={create.data.id} />
                </div>
                <div className="grid gap-2">
                  <p className="text-sm font-medium">{t.password}</p>
                  <CopyField label={t.password} value={create.data.password} />
                </div>
                <p className="text-muted-foreground text-xs">{t.domainsHint}</p>
              </div>
              <DialogFooter>
                <Button onClick={finish}>{t.done}</Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>{t.createSyncTitle}</DialogTitle>
                <DialogDescription>{t.createSyncHint}</DialogDescription>
              </DialogHeader>
              <div className="grid gap-2">
                <Label htmlFor="sync-exit">{t.exit}</Label>
                <NativeSelect
                  id="sync-exit"
                  className="w-full"
                  disabled={create.isPending}
                  value={exit}
                  onChange={(e) => setExit(e.target.value)}
                >
                  {exits.map((v) => (
                    <NativeSelectOption key={v} value={v}>
                      {exitName(v)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              {create.error && <Problem error={create.error} />}
              <DialogFooter>
                <Button disabled={create.isPending} onClick={() => create.mutate(exit)}>
                  {create.isPending ? t.creating : t.create}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={!!removing} onOpenChange={(open) => !open && !remove.isPending && setRemoving(undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.deleteSyncTitle}</DialogTitle>
            <DialogDescription>{removing && t.deleteSyncHint(removing.id, removing.indexers)}</DialogDescription>
          </DialogHeader>
          {remove.error && <Problem error={remove.error} />}
          <DialogFooter>
            <Button variant="ghost" disabled={remove.isPending} onClick={() => setRemoving(undefined)}>
              {t.cancel}
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => removing && remove.mutate(removing.id)}
            >
              {remove.isPending ? t.deleting : t.delete}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
