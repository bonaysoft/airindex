import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Cookie, Plus } from 'lucide-react'
import { useState } from 'react'
import { type CookieSync, createSync, removeSync, syncsQuery } from '../../shared/api'
import { Button, CopyField, Dialog, Loading, Problem } from '../../shared/ui'

const exitLabel = (exit: string) => (exit === 'direct' ? '直连' : exit)

export function BrowserSync({ exits }: { exits: string[] }) {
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
  return (
    <section className="panel block">
      <header className="row">
        <h2>浏览器同步</h2>
        <Button
          disabled={!list.data}
          onClick={() => {
            create.reset()
            setExit('direct')
            setChoosing(true)
          }}
        >
          <Plus aria-hidden />
          创建同步密钥
        </Button>
      </header>
      <p>
        在浏览器里登录 PT 站和音乐平台，CookieCloud
        扩展会把登录状态同步到这里。验证通过的站点自动添加并启用，登录续期也由浏览器完成。
      </p>
      {list.error ? (
        <Problem error={list.error} retry={list.refetch} />
      ) : !list.data ? (
        <Loading />
      ) : (
        <>
          <CopyField label="服务器地址" value={list.data.endpoint} />
          {list.data.syncs.length > 0 && (
            <ul className="sources">
              {list.data.syncs.map((sync) => (
                <li key={sync.id} className="summary">
                  <Cookie className="art" aria-hidden />
                  <div>
                    <strong>{sync.id}</strong>
                    <span>
                      {exitLabel(sync.exit)} ·{' '}
                      {sync.syncedAt ? `上次同步 ${new Date(sync.syncedAt).toLocaleString('zh-CN')}` : '尚未同步'} ·{' '}
                      {sync.indexers} 个索引器
                    </span>
                  </div>
                  <Button
                    className="danger"
                    onClick={() => {
                      remove.reset()
                      setRemoving(sync)
                    }}
                  >
                    删除
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {choosing && !create.data && (
        <Dialog title="创建同步密钥" close={() => setChoosing(false)} busy={create.isPending}>
          <fieldset className="fields" disabled={create.isPending}>
            <label>
              网络出口
              <select value={exit} onChange={(e) => setExit(e.target.value)}>
                {exits.map((v) => (
                  <option key={v} value={v}>
                    {exitLabel(v)}
                  </option>
                ))}
              </select>
              <small>同步添加的站点使用这个出口。选择与浏览器同一网络的出口，登录状态最稳定。</small>
            </label>
          </fieldset>
          {create.error && <Problem error={create.error} />}
          <div className="actions">
            <Button disabled={create.isPending} onClick={() => setChoosing(false)}>
              取消
            </Button>
            <Button className="primary" disabled={create.isPending} onClick={() => create.mutate(exit)}>
              {create.isPending ? '创建中…' : '创建'}
            </Button>
          </div>
        </Dialog>
      )}
      {create.data && (
        <Dialog
          title="同步密钥已创建"
          close={() => {
            setChoosing(false)
            create.reset()
          }}
        >
          <p>在 CookieCloud 扩展中选择「上传到服务器」，填入以下三项后保存。密码关闭后无法再次查看。</p>
          <div className="fields">
            <small>服务器地址</small>
            <CopyField label="服务器地址" value={create.data.endpoint} />
            <small>用户 KEY · UUID</small>
            <CopyField label="用户 KEY" value={create.data.id} />
            <small>端对端加密密码</small>
            <CopyField label="端对端加密密码" value={create.data.password} />
          </div>
          <p>
            <small>
              建议在扩展的「同步域名关键词」中只填写需要的站点，例如 music.163.com、y.qq.com 和你的 PT 站域名。
            </small>
          </p>
          <div className="actions">
            <Button
              className="primary"
              onClick={() => {
                setChoosing(false)
                create.reset()
              }}
            >
              完成
            </Button>
          </div>
        </Dialog>
      )}
      {removing && (
        <Dialog title="删除同步密钥？" busy={remove.isPending} close={() => setRemoving(undefined)}>
          <p>
            扩展将无法再用 {removing.id} 上传。由它管理的 {removing.indexers} 个索引器会退出登录，实例和设置保留。
          </p>
          {remove.error && <Problem error={remove.error} />}
          <div className="actions">
            <Button disabled={remove.isPending} onClick={() => setRemoving(undefined)}>
              取消
            </Button>
            <Button className="danger" disabled={remove.isPending} onClick={() => remove.mutate(removing.id)}>
              {remove.isPending ? '删除中…' : '确认删除'}
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  )
}
