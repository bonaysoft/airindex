import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Disc3, Plus, QrCode, Upload } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import {
  type Definition,
  diagnoseIndexer,
  disconnect,
  importSource,
  pollAuth,
  RequestError,
  removeIndexer,
  type Source,
  saveIndexer,
  sourcesQuery,
  startAuth,
  testIndexer,
  updateIndexer,
} from '../../shared/api'
import { Button, Dialog, Loading, Problem, Status } from '../../shared/ui'
import { Sites } from './sites'

type Mode = 'import' | 'qr' | 'disconnect'
type QRState =
  | { kind: 'loading' }
  | { kind: 'pending' | 'scanned'; image: string; instruction: string }
  | { kind: 'expired' }
  | { kind: 'error'; error: unknown }

function Scan({
  id,
  done,
  retry,
  exit,
}: {
  id: string
  exit?: string
  done: (login?: string) => void
  retry: () => void
}) {
  const [scan, setScan] = useState<QRState>({ kind: 'loading' })
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    let timer: number | undefined
    function fail(error: unknown) {
      if (!signal.aborted) setScan({ kind: 'error', error })
    }
    async function start() {
      const [initial, qr] = await Promise.all([startAuth(id, signal, exit), import('qrcode')])
      let image = '',
        previous = ''
      async function display(result: typeof initial) {
        if (signal.aborted) return
        if (result.status === 'connected') {
          done(result.login)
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
        timer = window.setTimeout(() => pollAuth(id, state, signal, exit).then(display).catch(fail), 2500)
      }
      await display(initial)
    }
    setScan({ kind: 'loading' })
    void start().catch(fail)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [id, done, exit])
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

const trackerLabels = new Map(
  Object.entries({
    username: '用户名',
    user: '用户名',
    password: '密码',
    pass: '密码',
    apikey: 'API Key',
    passkey: 'Passkey',
    cookie: 'Cookie',
    csrf_token: 'CSRF Token',
    useragent: 'User-Agent',
    pin: 'PIN',
    '2facode': '两步验证码',
    '2fa_code': '两步验证码',
    alt2fatoken: '两步验证码',
  }),
)
const optionalField = (key: string) => /^(useragent|2fa_?code|alt2fatoken)$/i.test(key)

function useTrackerFields({ fields, auth }: Source | Definition) {
  const [manual, setManual] = useState(false)
  const canSwitch = (auth === 'form' || auth === 'post') && !fields.includes('cookie')
  const active = manual
    ? ['cookie', ...fields.filter((key) => ['apikey', 'passkey', 'useragent', 'csrf_token'].includes(key))]
    : fields
  return { fields: active, manual, switchMode: canSwitch ? setManual : undefined }
}

function TrackerFields({
  config,
  change,
  reset,
}: {
  config: ReturnType<typeof useTrackerFields>
  change?: (key: string, value: string) => void
  reset: () => void
}) {
  const { fields, manual, switchMode } = config
  return (
    <>
      {switchMode && (
        <label>
          登录方式
          <select
            value={manual ? 'cookie' : 'account'}
            onChange={(e) => {
              reset()
              switchMode(e.target.value === 'cookie')
            }}
          >
            <option value="account">账号登录</option>
            <option value="cookie">手动填写 Cookie</option>
          </select>
        </label>
      )}
      {fields.map((key) => (
        <label key={`${manual}-${key}`}>
          {trackerLabels.get(key.toLowerCase()) ?? key}
          {optionalField(key) && '（可选）'}
          <input
            required={!optionalField(key)}
            name={key}
            type={['username', 'user', 'useragent'].includes(key.toLowerCase()) ? 'text' : 'password'}
            autoComplete="off"
            spellCheck={false}
            maxLength={key === 'cookie' ? 8192 : key === 'username' ? 256 : 1024}
            onChange={(e) => change?.(key, e.target.value)}
          />
          {key === 'cookie' && <small>请粘贴本人登录该站点后的 Cookie，仅使用你有权访问的账号。</small>}
        </label>
      ))}
    </>
  )
}
function Account({
  source,
  close,
  done,
  disconnecting,
}: {
  source: Source
  disconnecting: boolean
  close: () => void
  done: () => void
}) {
  const [attempt, setAttempt] = useState(0)
  const [mode, setMode] = useState<Mode>(disconnecting ? 'disconnect' : source.qr ? 'qr' : 'import')
  const tracker = source.platform.startsWith('bt:')
  const config = useTrackerFields(source)
  const [probe, setProbe] = useState('Ubuntu')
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
      return importSource(source.id, account, source.probeOnConnect ? probe : undefined)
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
          <p>断开「{source.name}」的账号后，所有客户端都将无法再通过这个账号下载资源。</p>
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
          {source.connected && <p>连接成功后将替换「{source.account}」，旧下载链接将失效。</p>}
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
                const data = new FormData(event.currentTarget)
                if (tracker) {
                  for (const key of config.fields)
                    if (optionalField(key) && !String(data.get(key) ?? '').trim()) data.delete(key)
                  return change.mutate(JSON.stringify(Object.fromEntries(data)))
                }
                const text = data.get('account')
                if (typeof text === 'string') change.mutate(text.trim())
              }}
            >
              {tracker ? (
                <fieldset className="fields" disabled={change.isPending}>
                  {source.probeOnConnect && (
                    <label>
                      测试关键词
                      <input required maxLength={160} value={probe} onChange={(e) => setProbe(e.target.value)} />
                      <small>搜索到结果后才会保存账号。</small>
                    </label>
                  )}
                  <TrackerFields config={config} reset={change.reset} />
                </fieldset>
              ) : (
                <label>
                  账号数据（JSON）{source.fields.length > 0 && source.fields.join('、')}
                  <textarea
                    autoComplete="off"
                    spellCheck={false}
                    name="account"
                    rows={5}
                    required
                    placeholder="粘贴已导出的账号数据…"
                  />
                </label>
              )}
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

type Modal = { close: () => void; done: () => void }
function Setup({
  definition,
  exits,
  close,
  done,
  back,
}: Modal & { definition: Definition; exits: string[]; back: () => void }) {
  const [name, setName] = useState(definition.name)
  const [probe, setProbe] = useState(definition.probe ?? 'Ubuntu')
  const [exit, setExit] = useState(exits[0] ?? '')
  const [mode, setMode] = useState<'public' | 'qr' | 'import'>(definition.required ? 'import' : 'public')
  const [attempt, setAttempt] = useState(0)
  const [login, setLogin] = useState<string>()
  const [text, setText] = useState('')
  const [credentials, setCredentials] = useState<Record<string, string>>({})
  const tracker = definition.type === 'site' && definition.required
  const config = useTrackerFields(definition)
  const check = useMutation({
    gcTime: 0,
    mutationFn: () => {
      let account: unknown
      if (tracker) account = Object.fromEntries(Object.entries(credentials).filter(([, value]) => value.trim()))
      else if (mode === 'import') {
        try {
          account = JSON.parse(text)
        } catch {
          throw new RequestError(400, '请粘贴有效的账号数据。')
        }
      }
      return testIndexer({
        name,
        platform: definition.id,
        exit,
        account,
        login,
        probe: definition.type === 'site' ? probe : undefined,
      })
    },
  })
  const save = useMutation({ gcTime: 0, mutationFn: saveIndexer, onSuccess: done })
  const busy = check.isPending || save.isPending
  function reset() {
    check.reset()
    save.reset()
  }
  return (
    <Dialog title={`添加${definition.name}`} close={close} busy={save.isPending}>
      <fieldset disabled={busy} className="fields">
        <label>
          名称
          <input
            maxLength={64}
            value={name}
            onChange={(e) => {
              reset()
              setName(e.target.value)
            }}
          />
        </label>
        <label>
          网络出口
          <select
            value={exit}
            onChange={(e) => {
              reset()
              setLogin(undefined)
              setExit(e.target.value)
            }}
          >
            {exits.map((v) => (
              <option key={v} value={v}>
                {v === 'direct' ? '直连' : v}
              </option>
            ))}
          </select>
        </label>
        {definition.route && <small>仅使用部署者授权的出口。上游使用 HTTP 明文传输，请确认网络可信。</small>}
        {definition.action && (
          <small>
            每次取种需管理员确认{{ thanks: '致谢', comment: '评论', login: '重新登录' }[definition.action]}
            ，不支持无人值守取种。
          </small>
        )}
        {definition.type === 'site' && (
          <label>
            测试关键词
            <input
              required
              maxLength={160}
              value={probe}
              onChange={(e) => {
                reset()
                setProbe(e.target.value)
              }}
            />
            <small>输入该站点收录的公开授权资源名称。测试找到结果后即可保存。</small>
          </label>
        )}
        {definition.importable && !definition.required && (
          <div className="switch">
            <Button
              aria-pressed={mode === 'public'}
              onClick={() => {
                reset()
                setLogin(undefined)
                setMode('public')
              }}
            >
              不登录
            </Button>
            {definition.qr && (
              <Button
                aria-pressed={mode === 'qr'}
                onClick={() => {
                  reset()
                  setMode('qr')
                }}
              >
                扫码登录
              </Button>
            )}
            <Button
              aria-pressed={mode === 'import'}
              onClick={() => {
                reset()
                setLogin(undefined)
                setMode('import')
              }}
            >
              导入账号
            </Button>
          </div>
        )}
        {mode === 'qr' &&
          (login ? (
            <Status connected />
          ) : (
            <Scan key={attempt} id={definition.id} exit={exit} done={setLogin} retry={() => setAttempt((n) => n + 1)} />
          ))}
        {tracker && (
          <TrackerFields
            config={config}
            reset={() => {
              reset()
              setCredentials({})
            }}
            change={(key, value) => {
              reset()
              setCredentials((previous) => ({ ...previous, [key]: value }))
            }}
          />
        )}
        {!tracker && mode === 'import' && (
          <label>
            账号数据（JSON）{definition.fields.length > 0 && definition.fields.join('、')}
            <textarea
              autoComplete="off"
              spellCheck={false}
              rows={4}
              value={text}
              onChange={(e) => {
                reset()
                setText(e.target.value)
              }}
            />
          </label>
        )}
      </fieldset>
      {check.data && <p role="status">测试成功，可以保存。</p>}
      {(check.error || save.error) && <Problem error={check.error || save.error} />}
      <div className="actions">
        <Button disabled={busy} onClick={back}>
          上一步
        </Button>
        <Button disabled={save.isPending} onClick={close}>
          取消
        </Button>
        {check.data ? (
          <Button disabled={busy} className="primary" onClick={() => check.data && save.mutate(check.data.token)}>
            {busy ? '保存中…' : '保存'}
          </Button>
        ) : (
          <Button
            className="primary"
            disabled={
              busy ||
              !name.trim() ||
              (definition.type === 'site' && !probe.trim()) ||
              (mode === 'qr' && !login) ||
              (mode === 'import' &&
                (tracker ? config.fields.some((k) => !optionalField(k) && !credentials[k]?.trim()) : !text.trim()))
            }
            onClick={() => check.mutate()}
          >
            {busy ? '测试中…' : '测试'}
          </Button>
        )}
      </div>
    </Dialog>
  )
}

function Directory({
  directory,
  exits,
  routes,
  close,
  done,
}: Modal & { routes: Record<string, string[]>; directory: Definition[]; exits: string[] }) {
  const [chosen, choose] = useState<Definition>()
  const [q, filter] = useState('')
  const [type, setType] = useState('')
  const items = directory.filter(
    (d) => (!type || type === d.type) && [d.name, d.id].some((n) => n.toLowerCase().includes(q.trim().toLowerCase())),
  )
  if (chosen)
    return (
      <Setup
        definition={chosen}
        exits={chosen.allowedExits ?? (chosen.type === 'site' && !chosen.required ? ['direct'] : exits)}
        close={close}
        done={done}
        back={() => choose(undefined)}
      />
    )
  return (
    <Dialog title="添加索引器" close={close}>
      <div className="fields">
        <input
          type="search"
          aria-label="按名称筛选"
          placeholder="搜索名称…"
          value={q}
          onChange={(e) => filter(e.target.value)}
        />
        <select aria-label="按类型筛选" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">全部类型</option>
          <option value="music">音乐</option>
          <option value="site">站点</option>
        </select>
        {items.map((d) => (
          <Button
            key={d.id}
            disabled={d.allowedExits?.length === 0}
            className="directory-item"
            onClick={() => choose(d)}
          >
            <Disc3 aria-hidden />
            {d.name}
            <small>{d.allowedExits?.length === 0 ? '需配置专用出口' : d.type === 'music' ? '音乐' : '站点'}</small>
            <ArrowRight aria-hidden />
          </Button>
        ))}
        {type !== 'music' && <Sites routes={routes} choose={choose} query={q} onlySites={type === 'site'} />}
        {!items.length && type === 'music' && <p>没有匹配的索引器。</p>}
      </div>
    </Dialog>
  )
}
function Manage({ source, close, done }: Modal & { source: Source }) {
  const [name, setName] = useState(source.name)
  const [enabled, setEnabled] = useState(source.enabled)
  const [mode, setMode] = useState<'edit' | 'account' | 'disconnect' | 'delete'>('edit')
  const [probe, setProbe] = useState(source.probe ?? 'Ubuntu')
  const site = source.platform.startsWith('bt:')
  const check = useMutation({ mutationFn: () => diagnoseIndexer(source.id, site ? probe : undefined) })
  const change = useMutation({
    mutationFn: async () => {
      if (mode === 'delete') await removeIndexer(source.id)
      else await updateIndexer(source.id, name, enabled)
    },
    onSuccess: done,
  })
  if (mode === 'account' || mode === 'disconnect')
    return <Account disconnecting={mode === 'disconnect'} source={source} close={() => setMode('edit')} done={done} />
  const deleting = mode === 'delete'
  return (
    <Dialog title={deleting ? `删除${source.name}？` : '管理索引器'} close={close} busy={change.isPending}>
      {deleting ? (
        <p>删除后将清除账号，客户端无法再搜索此索引器，已发出的下载链接也将失效。</p>
      ) : (
        <fieldset className="fields" disabled={change.isPending}>
          <label>
            名称
            <input maxLength={64} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="row">
            启用索引器
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          </label>
          {source.importable && (
            <>
              <div className="row">
                <Status connected={source.connected} />
                <span>{source.account}</span>
              </div>
              <div className="switch">
                <Button onClick={() => setMode('account')}>{source.connected ? '重新连接' : '连接账号'}</Button>
                {source.connected && <Button onClick={() => setMode('disconnect')}>断开账号</Button>}
              </div>
            </>
          )}
          <a className="text-link" href="/?page=exits">
            网络出口 · {source.exit === 'direct' ? '直连' : source.exit} <ArrowRight aria-hidden />
          </a>
          {site && (
            <label>
              测试关键词
              <input
                maxLength={160}
                value={probe}
                onChange={(e) => {
                  check.reset()
                  setProbe(e.target.value)
                }}
              />
            </label>
          )}
          <Button disabled={check.isPending || (site && !probe.trim())} onClick={() => check.mutate()}>
            {check.isPending ? '测试中…' : '测试当前连接'}
          </Button>
          {check.data && (
            <p role="status">
              {source.connected ? '账号验证通过，' : ''}搜索正常 ·{' '}
              {check.data.exit === 'direct' ? '直连' : check.data.exit}{' '}
              {check.data.region && (
                <>
                  {' '}
                  · {check.data.region} / {check.data.colo}
                </>
              )}
            </p>
          )}
          {check.error && <Problem error={check.error} />}
          <small>实例 ID · {source.id}</small>
        </fieldset>
      )}
      {change.error && <Problem error={change.error} />}
      <div className="actions">
        {!deleting && (
          <Button
            disabled={change.isPending}
            className="danger"
            onClick={() => {
              change.reset()
              setMode('delete')
            }}
          >
            删除
          </Button>
        )}
        <Button disabled={change.isPending} onClick={close}>
          取消
        </Button>
        <Button
          disabled={change.isPending || (!deleting && !name.trim())}
          className={deleting ? 'danger' : 'primary'}
          onClick={() => change.mutate()}
        >
          {deleting ? '确认删除' : '保存'}
        </Button>
      </div>
    </Dialog>
  )
}
export function Sources({ selected }: { selected: string | null }) {
  const { data, error, refetch } = useQuery(sourcesQuery)
  const cache = useQueryClient()
  const [open, setOpen] = useState<Source | 'add'>()
  const done = useCallback(() => {
    setOpen(undefined)
    void cache.invalidateQueries()
  }, [cache])
  const close = () => setOpen(undefined)
  return (
    <>
      <header className="row">
        <h1>索引器</h1>
        <Button className="primary" disabled={!data} onClick={() => setOpen('add')}>
          <Plus aria-hidden />
          添加索引器
        </Button>
      </header>
      {error ? (
        <Problem error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : !data.sources.length ? (
        <p className="panel center">还没有索引器，添加后即可搜索。</p>
      ) : (
        <ul className="panel sources">
          {data.sources.map((s) => (
            <li key={s.id} className="summary" data-selected={s.id === selected}>
              <Disc3 className="art" aria-hidden />
              <div>
                <strong>{s.name}</strong>
                <span>
                  {data.directory.find((d) => d.id === s.platform)?.name ?? s.platform.split(':').at(-1)} ·{' '}
                  {s.exit === 'direct' ? '直连' : s.exit} ·{' '}
                  {s.platform.startsWith('bt:')
                    ? s.required
                      ? s.account || '请重新登录'
                      : '无需登录'
                    : s.account || (s.importable ? '未登录' : '无需登录')}
                </span>
              </div>
              <span className={s.enabled ? 'status live' : 'status'}>
                <i />
                {s.enabled ? '已启用' : '已停用'}
              </span>
              <Button onClick={() => setOpen(s)}>管理</Button>
            </li>
          ))}
        </ul>
      )}
      {data &&
        open &&
        (open === 'add' ? (
          <Directory routes={data.routes} directory={data.directory} exits={data.exits} close={close} done={done} />
        ) : (
          <Manage source={open} close={close} done={done} />
        ))}
    </>
  )
}
