import { useMutation, useQuery } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { useState } from 'react'
import {
  diagnoseIndexer,
  disconnect,
  exitsQuery,
  importSource,
  removeIndexer,
  type Source,
  setSourceExit,
} from '@/shared/api'
import { Button } from '@/shared/ui/button'
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { Problem, StatusDot } from '@/shared/ui/feedback'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'
import { Credentials } from './credentials'
import { messages } from './messages'
import { accountFrom, complete, credentialFields, directMediaHint, exitLabel, instanceLabel } from './model'

export function ExitChoice({
  source,
  exits,
  allowed,
  done,
}: {
  source: Pick<Source, 'id' | 'name' | 'exit' | 'directMedia'>
  exits: string[]
  allowed: string[]
  done: () => void
}) {
  const [draft, setDraft] = useState(source.exit)
  const save = useMutation({ mutationFn: (exit: string) => setSourceExit(source.id, exit), onSuccess: done })
  const missing = !exits.includes(source.exit)
  const t = messages().manage
  return (
    <div className="grid gap-2">
      <Label htmlFor="manage-exit">{t.exit}</Label>
      <div className="flex gap-2">
        <NativeSelect
          id="manage-exit"
          className="w-full"
          aria-label={t.exitOf(source.name)}
          disabled={save.isPending}
          value={draft}
          onChange={(event) => {
            save.reset()
            setDraft(event.currentTarget.value)
          }}
        >
          {!allowed.includes(draft) && (
            <NativeSelectOption disabled value={draft}>
              {t.unavailable(exitLabel(draft))}
            </NativeSelectOption>
          )}
          {allowed.map((id) => (
            <NativeSelectOption key={id} value={id}>
              {exitLabel(id)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button
          variant="outline"
          disabled={draft === source.exit || !allowed.includes(draft) || save.isPending}
          onClick={() => save.mutate(draft)}
        >
          {save.isPending ? t.saving : t.change}
        </Button>
      </div>
      {source.directMedia && <p className="text-muted-foreground text-xs">{directMediaHint()}</p>}
      {missing && <p className="text-destructive text-xs">{t.exitGone}</p>}
      {save.error && <Problem error={save.error} />}
    </div>
  )
}

function Connect({ source, done, cancel }: { source: Source; done: () => void; cancel: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [probe, setProbe] = useState(source.probe ?? 'Ubuntu')
  const fields = credentialFields(source.fields)
  const t = messages().manage
  const connect = useMutation({
    gcTime: 0,
    mutationFn: () => importSource(source.id, accountFrom(fields, values), source.probeOnConnect ? probe : undefined),
    onSuccess: done,
  })
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        connect.mutate()
      }}
    >
      <DialogHeader>
        <DialogTitle>{t.connectTitle(source.name)}</DialogTitle>
        {source.connected && <DialogDescription>{t.replaces(source.account)}</DialogDescription>}
      </DialogHeader>
      <fieldset className="grid gap-4" disabled={connect.isPending}>
        {source.probeOnConnect && (
          <div className="grid gap-2">
            <Label htmlFor="connect-probe">{t.testQuery}</Label>
            <Input id="connect-probe" maxLength={160} value={probe} onChange={(e) => setProbe(e.target.value)} />
          </div>
        )}
        <Credentials
          fields={fields}
          values={values}
          change={(key, value) => setValues((previous) => ({ ...previous, [key]: value }))}
        />
      </fieldset>
      {connect.error && <Problem error={connect.error} />}
      <DialogFooter>
        <Button variant="ghost" disabled={connect.isPending} onClick={cancel}>
          {messages().back}
        </Button>
        <Button type="submit" disabled={connect.isPending || !complete(fields, values)}>
          {connect.isPending ? t.connecting : t.connect}
        </Button>
      </DialogFooter>
    </form>
  )
}

type Mode = 'edit' | 'connect' | 'disconnect' | 'delete'

export function ManageIndexer({ source, done }: { source: Source; done: (closed?: boolean) => void }) {
  const [mode, setMode] = useState<Mode>('edit')
  const channel = source.platform.startsWith('telegram:')
  const [probe, setProbe] = useState(source.probe ?? 'Ubuntu')
  const network = useQuery(exitsQuery)
  const site = source.platform.startsWith('bt:')
  const m = messages()
  const t = m.manage
  const check = useMutation({
    mutationFn: () => diagnoseIndexer(source.id, site ? probe : undefined),
    onSettled: () => {
      if (channel) done()
    },
  })
  const remove = useMutation({ mutationFn: () => removeIndexer(source.id), onSuccess: () => done(true) })
  const signOut = useMutation({
    mutationFn: () => disconnect(source.id),
    onSuccess: () => {
      setMode('edit')
      done()
    },
  })
  if (mode === 'connect')
    return (
      <Connect
        source={source}
        cancel={() => setMode('edit')}
        done={() => {
          setMode('edit')
          done()
        }}
      />
    )
  if (mode === 'delete' || mode === 'disconnect') {
    const deleting = mode === 'delete'
    const action = deleting ? remove : signOut
    return (
      <div className="grid gap-4">
        <DialogHeader>
          <DialogTitle>
            {deleting ? t.confirmDelete(instanceLabel(source)) : t.confirmDisconnect(instanceLabel(source))}
          </DialogTitle>
          <DialogDescription>
            {deleting ? t.deleteNote : t.disconnectNote}
            {deleting && source.sync && t.resyncNote}
          </DialogDescription>
        </DialogHeader>
        {action.error && <Problem error={action.error} />}
        <DialogFooter>
          <Button variant="ghost" disabled={action.isPending} onClick={() => setMode('edit')}>
            {m.cancel}
          </Button>
          <Button variant="destructive" disabled={action.isPending} onClick={() => action.mutate()}>
            {action.isPending ? t.working : deleting ? m.delete : t.disconnect}
          </Button>
        </DialogFooter>
      </div>
    )
  }
  const route = network.data?.sources.find((item) => item.id === source.id)
  const exits = network.data?.exits ?? []
  const allowed = route?.allowedExits ?? (route?.directOnly ? ['direct'] : exits)
  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{instanceLabel(source)}</DialogTitle>
        <DialogDescription className="font-mono text-xs">{source.id}</DialogDescription>
      </DialogHeader>
      {network.data && (
        <ExitChoice
          source={source}
          exits={exits}
          allowed={allowed}
          done={() => {
            check.reset()
            done()
          }}
        />
      )}
      {network.error && <Problem error={network.error} retry={network.refetch} />}
      {(source.browserSync || source.importable) && (
        <div className="grid gap-2">
          <p className="text-sm font-medium">{t.account}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex-1">
              <StatusDot tone={source.connected ? 'ok' : 'warn'}>
                {source.connected ? (source.account ?? m.account.signedIn) : t.signedOut}
                {source.browserSync && t.syncSuffix}
              </StatusDot>
            </span>
            {source.browserSync && !source.connected && source.signIn && (
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={
                  <a href={source.signIn} target="_blank" rel="noreferrer">
                    {m.signIn}
                    <ExternalLink aria-hidden />
                  </a>
                }
              />
            )}
            {source.importable && (
              <Button variant="outline" size="sm" onClick={() => setMode('connect')}>
                {source.connected ? t.reconnect : t.connectAccount}
              </Button>
            )}
            {source.importable && source.connected && (
              <Button variant="ghost" size="sm" onClick={() => setMode('disconnect')}>
                {t.disconnect}
              </Button>
            )}
          </div>
          {source.browserSync && <p className="text-muted-foreground text-xs">{t.syncRenew}</p>}
        </div>
      )}
      <div className="grid gap-2">
        {channel ? (
          <p className="text-muted-foreground text-xs">{t.channelHint}</p>
        ) : (
          <Label htmlFor="manage-probe">{t.test}</Label>
        )}
        <div className="flex gap-2">
          {site && (
            <Input
              id="manage-probe"
              aria-label={t.testQuery}
              maxLength={160}
              value={probe}
              onChange={(e) => {
                check.reset()
                setProbe(e.target.value)
              }}
            />
          )}
          <Button
            variant="outline"
            disabled={check.isPending || (site && !probe.trim())}
            onClick={() => check.mutate()}
          >
            {check.isPending ? t.testing : channel ? t.checkChannel : t.testSearch}
          </Button>
        </div>
        {check.data && (
          <p role="status" className="text-success text-xs">
            {channel ? m.channelHealth.reachable : t.passed(source.connected, exitLabel(check.data.exit))}
            {check.data.region && ` · ${check.data.region} / ${check.data.colo}`}
          </p>
        )}
        {check.error && <Problem error={check.error} />}
      </div>
      <DialogFooter className="sm:justify-between">
        <Button variant="destructive" onClick={() => setMode('delete')}>
          {m.delete}
        </Button>
      </DialogFooter>
    </div>
  )
}
