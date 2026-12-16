import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Disc3, QrCode, RefreshCw, Upload } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import {
  disconnect,
  importSource,
  pollAuth,
  RequestError,
  type Source,
  sourcesQuery,
  startAuth,
} from '../../shared/api'
import { Button, Dialog, Loading, Problem, Status } from '../../shared/ui'

type Mode = 'import' | 'qr' | 'disconnect'
type QRState =
  | { kind: 'loading' }
  | { kind: 'pending' | 'scanned'; image: string; instruction: string }
  | { kind: 'expired' }
  | { kind: 'error'; error: unknown }

function Scan({ id, done, retry }: { id: string; done: () => void; retry: () => void }) {
  const [scan, setScan] = useState<QRState>({ kind: 'loading' })
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    let timer: number | undefined
    function fail(error: unknown) {
      if (!signal.aborted) setScan({ kind: 'error', error })
    }
    async function start() {
      const [initial, qr] = await Promise.all([startAuth(id, signal), import('qrcode')])
      let image = '',
        previous = ''
      async function display(result: typeof initial) {
        if (signal.aborted) return
        if (result.status === 'connected') {
          done()
          return
        }
        if (result.status === 'expired') {
          setScan({ kind: 'expired' })
          return
        }
        if (result.status === 'failed') throw new RequestError(400, '验证失败，请重新登录。')
        const { state, challenge } = result
        const { url, format, purpose, progress } = challenge
        if (url !== previous) {
          if (format === 'image' && !url.startsWith('https://open.weixin.qq.com/connect/qrcode/'))
            throw new Error('Invalid image')
          image = format === 'image' ? url : await qr.toDataURL(url, { width: 420, margin: 3 })
          previous = url
        }
        if (signal.aborted) return
        const instruction =
          purpose === 'verification'
            ? '需要再次验证，请重新扫码。'
            : format === 'image'
              ? '请用微信扫码登录。'
              : '请用手机上的音乐应用扫码登录。'
        setScan({ kind: progress === 'waiting_confirmation' ? 'scanned' : 'pending', image, instruction })
        timer = window.setTimeout(() => pollAuth(id, state, signal).then(display).catch(fail), 2500)
      }
      await display(initial)
    }
    setScan({ kind: 'loading' })
    void start().catch(fail)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [id, done])
  if (scan.kind === 'loading') return <Loading label="获取二维码…" />
  if (scan.kind === 'error') return <Problem error={scan.error} retry={retry} />
  if (scan.kind === 'expired')
    return (
      <div className="center">
        <p>二维码已过期</p>
        <Button onClick={retry}>刷新二维码</Button>
      </div>
    )
  return (
    <div className="qr">
      <img src={scan.image} alt="账号登录二维码" width="210" height="210" />
      <p aria-live="polite">{scan.kind === 'pending' ? scan.instruction : '已扫码，请在手机上确认登录。'}</p>
    </div>
  )
}

function Account({ source, close, done }: { source: Source; close: () => void; done: () => void }) {
  const [attempt, setAttempt] = useState(0)
  const [mode, setMode] = useState<Mode>(source.connected ? 'disconnect' : source.qr ? 'qr' : 'import')
  const change = useMutation({
    gcTime: 0,
    mutationFn: async (text: string) => {
      if (mode === 'disconnect') return disconnect(source.id)
      let account: unknown
      try {
        account = JSON.parse(text)
      } catch {
        throw new RequestError(400, '请粘贴有效的 JSON 账号数据。')
      }
      return importSource(source.id, account)
    },
    onSuccess: done,
  })
  return (
    <Dialog
      title={mode === 'disconnect' ? `断开${source.name}？` : `连接${source.name}`}
      close={close}
      busy={change.isPending}
    >
      {mode === 'disconnect' ? (
        <>
          <p>断开后，所有客户端都将无法再通过这个账号获取歌曲。</p>
          <div className="actions">
            <Button disabled={change.isPending} onClick={close}>
              取消
            </Button>
            <Button disabled={change.isPending} className="danger" onClick={() => change.mutate('')}>
              {change.isPending ? '断开中…' : '确认断开'}
            </Button>
          </div>
        </>
      ) : (
        <>
          {source.qr && (
            <div className="switch">
              <Button
                aria-pressed={mode === 'qr'}
                disabled={change.isPending}
                onClick={() => {
                  change.reset()
                  setMode('qr')
                }}
              >
                <QrCode aria-hidden />
                扫码登录
              </Button>
              <Button aria-pressed={mode === 'import'} disabled={change.isPending} onClick={() => setMode('import')}>
                <Upload aria-hidden />
                导入账号
              </Button>
            </div>
          )}
          {mode === 'qr' ? (
            <Scan key={attempt} retry={() => setAttempt((n) => n + 1)} id={source.id} done={done} />
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const text = new FormData(event.currentTarget).get('account')
                if (typeof text === 'string') change.mutate(text.trim())
              }}
            >
              <label>
                账号数据（JSON）
                <textarea
                  autoComplete="off"
                  spellCheck={false}
                  name="account"
                  rows={5}
                  required
                  placeholder="粘贴已导出的账号数据…"
                />
              </label>
              <div className="actions">
                <button type="submit" className="btn primary" disabled={change.isPending}>
                  {change.isPending ? '导入中…' : '导入并连接'}
                </button>
              </div>
            </form>
          )}
        </>
      )}
      {change.error && <Problem error={change.error} />}
    </Dialog>
  )
}

export function Sources({ selected }: { selected: string | null }) {
  const { data, error, isFetching, refetch } = useQuery(sourcesQuery)
  const cache = useQueryClient()
  const [open, setOpen] = useState<Source>()
  const done = useCallback(() => {
    setOpen(undefined)
    void cache.invalidateQueries({ queryKey: sourcesQuery.queryKey })
  }, [cache])
  return (
    <>
      <header className="row">
        <h1>音源</h1>
        <Button disabled={isFetching} onClick={() => void refetch()}>
          <RefreshCw className={isFetching ? 'spin' : ''} aria-hidden />
          刷新
        </Button>
      </header>
      {error ? (
        <Problem error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : (
        <ul className="panel sources">
          {data.sources.map((s) => (
            <li key={s.id} className="summary" data-selected={s.id === selected}>
              <Disc3 className="art" aria-hidden />
              <div>
                <strong>{s.name}</strong>
                <span>
                  {s.account && s.connected ? `${s.account} · ` : ''}
                  {s.search ? '搜索与下载' : '下载'}
                </span>
              </div>
              <Status connected={s.connected} />
              <Button className={s.connected ? '' : 'primary'} onClick={() => setOpen(s)}>
                {s.connected ? '断开' : '连接'}
                {!s.connected && <ArrowRight aria-hidden />}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {open && <Account source={open} close={() => setOpen(undefined)} done={done} />}
    </>
  )
}
