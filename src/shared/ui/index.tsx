import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { AlertCircle, LoaderCircle, X } from 'lucide-react'
import { type ReactNode, useEffect, useId, useRef } from 'react'
import { RequestError } from '../api'

export function Button({ className = '', ...props }: ButtonPrimitive.Props) {
  return <ButtonPrimitive type="button" data-slot="button" className={`btn ${className}`} {...props} />
}

export function Loading({ label = '载入中…' }: { label?: string }) {
  return (
    <div className="center" role="status">
      <LoaderCircle className="spin" aria-hidden />
      {label}
    </div>
  )
}

export function Problem({ error, retry }: { error: unknown; retry?: () => void }) {
  const expired = error instanceof RequestError && error.status === 401
  return (
    <div className="problem" role="alert">
      <AlertCircle aria-hidden size={18} />
      <span>
        {expired ? '登录已过期。' : error instanceof RequestError ? error.message : '请求没有完成，请稍后重试。'}
      </span>
      {expired ? <a href="/auth/login">重新登录</a> : retry && <Button onClick={retry}>重试</Button>}
    </div>
  )
}

export function Dialog({
  title,
  children,
  close,
  busy = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) close()
      }}
    >
      <header className="row">
        <h2 id={id}>{title}</h2>
        <Button className="icon" aria-label="关闭" disabled={busy} onClick={close}>
          <X aria-hidden />
        </Button>
      </header>
      {children}
    </dialog>
  )
}

export function Status({ connected }: { connected: boolean }) {
  return (
    <span className={connected ? 'status live' : 'status'}>
      <i />
      {connected ? '已连接' : '未连接'}
    </span>
  )
}
