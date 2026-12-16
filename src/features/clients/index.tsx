import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, KeyRound, Plus } from 'lucide-react'
import { useState } from 'react'
import { issueKey, keysQuery, removeKey } from '../../shared/api'
import { Button, Dialog, Loading, Problem } from '../../shared/ui'

function CopyField({ value, label }: { value: string; label: string }) {
  const [feedback, setFeedback] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setFeedback('已复制')
    } catch {
      setFeedback('请手动复制')
    }
  }
  return (
    <div className="copy-field">
      <input value={value} readOnly aria-label={label} onFocus={(event) => event.currentTarget.select()} />
      <Button onClick={copy} aria-label={`复制${label}`}>
        {feedback ? <Check aria-hidden /> : <Copy aria-hidden />}
        <span aria-live="polite">{feedback || '复制'}</span>
      </Button>
    </div>
  )
}

export function Clients({ endpoint }: { endpoint: string }) {
  const [selected, setSelected] = useState('')
  const cache = useQueryClient()
  function refresh() {
    void cache.invalidateQueries({ queryKey: keysQuery.queryKey })
  }
  const list = useQuery(keysQuery)
  const create = useMutation({ mutationFn: issueKey, gcTime: 0, onSuccess: refresh })
  const revoke = useMutation({
    mutationFn: removeKey,
    onSuccess: () => {
      setSelected('')
      refresh()
    },
  })
  return (
    <>
      <h1>客户端</h1>
      <section className="panel block">
        <h2>Torznab 地址</h2>
        <p>在客户端添加 Torznab 索引器，填入下方地址和独立密钥。音频使用 HTTP 下载，种子和磁力链接用 BT 客户端打开。</p>
        <CopyField label="索引器地址" value={endpoint} />
      </section>
      <section>
        <header className="row">
          <h2>访问密钥</h2>
          <Button className="primary" disabled={create.isPending} onClick={() => create.mutate()}>
            <Plus aria-hidden />
            {create.isPending ? '创建中…' : '创建密钥'}
          </Button>
        </header>
        {create.error && <Problem error={create.error} />}
        {list.error ? (
          <Problem error={list.error} retry={list.refetch} />
        ) : !list.data ? (
          <Loading />
        ) : !list.data.keys.length ? (
          <p className="center panel">还没有访问密钥</p>
        ) : (
          <ul className="panel">
            {list.data.keys.map((key) => (
              <li className="summary" key={key.id}>
                <KeyRound className="art" aria-hidden />
                <div>
                  <strong>{key.id}</strong>
                  <span>创建于 {new Date(key.createdAt).toLocaleString('zh-CN')}</span>
                </div>
                <Button
                  className="danger"
                  onClick={() => {
                    revoke.reset()
                    setSelected(key.id)
                  }}
                >
                  撤销
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {create.data && (
        <Dialog title="密钥已创建" close={create.reset}>
          <p>请立即保存新密钥。关闭后将无法再次查看。</p>
          <CopyField label="密钥" value={create.data.key} />
          <div className="actions">
            <Button className="primary" onClick={() => create.reset()}>
              完成
            </Button>
          </div>
        </Dialog>
      )}
      {selected && (
        <Dialog title="撤销访问密钥？" busy={revoke.isPending} close={() => setSelected('')}>
          <p>使用密钥 {selected} 的客户端将立即失去访问权限。</p>
          {revoke.error && <Problem error={revoke.error} />}
          <div className="actions">
            <Button disabled={revoke.isPending} onClick={() => setSelected('')}>
              取消
            </Button>
            <Button className="danger" disabled={revoke.isPending} onClick={() => revoke.mutate(selected)}>
              {revoke.isPending ? '撤销中…' : '确认撤销'}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  )
}
