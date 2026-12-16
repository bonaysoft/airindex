import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Cookie, Plus } from 'lucide-react'
import { useState } from 'react'
import { type CookieSync, createSync, removeSync, syncsQuery } from '@/shared/api'
import { Button } from '@/shared/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { CopyField, Loading, Problem } from '@/shared/ui/feedback'
import { Label } from '@/shared/ui/label'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'
import { exitName } from './exits'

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
  const finish = () => {
    setChoosing(false)
    create.reset()
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>浏览器同步</CardTitle>
        <CardDescription>
          在浏览器里登录 BT 站点和音乐平台，CookieCloud
          扩展把登录状态同步到这里。验证通过的站点会自动添加为索引器，续期也由浏览器完成。
        </CardDescription>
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
            创建同步密钥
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
              <p className="text-sm font-medium">服务器地址</p>
              <CopyField label="CookieCloud 服务器地址" value={list.data.endpoint} />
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
                        {sync.syncedAt ? `上次同步 ${new Date(sync.syncedAt).toLocaleString('zh-CN')}` : '还没有同步'} ·{' '}
                        {sync.indexers} 个索引器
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
                      删除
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
                <DialogTitle>同步密钥已创建</DialogTitle>
                <DialogDescription>
                  在 CookieCloud 扩展里选择「上传到服务器」，填入下面三项。密码关闭后无法再次查看。
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-3">
                <div className="grid gap-2">
                  <p className="text-sm font-medium">服务器地址</p>
                  <CopyField label="服务器地址" value={create.data.endpoint} />
                </div>
                <div className="grid gap-2">
                  <p className="text-sm font-medium">用户 KEY · UUID</p>
                  <CopyField label="用户 KEY" value={create.data.id} />
                </div>
                <div className="grid gap-2">
                  <p className="text-sm font-medium">端对端加密密码</p>
                  <CopyField label="端对端加密密码" value={create.data.password} />
                </div>
                <p className="text-muted-foreground text-xs">
                  在扩展的「同步域名关键词」里只填需要的站点，例如 music.163.com、y.qq.com 和你的 BT 站点域名。
                </p>
              </div>
              <DialogFooter>
                <Button onClick={finish}>完成</Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>创建同步密钥</DialogTitle>
                <DialogDescription>
                  同步添加的索引器使用这个出口。选和浏览器同一网络的出口，登录最稳定。
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-2">
                <Label htmlFor="sync-exit">网络出口</Label>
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
                  {create.isPending ? '创建中…' : '创建'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={!!removing} onOpenChange={(open) => !open && !remove.isPending && setRemoving(undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>删除同步密钥？</DialogTitle>
            <DialogDescription>
              扩展将无法再用 {removing?.id} 上传。由它管理的 {removing?.indexers}{' '}
              个索引器会退出登录，索引器和它们的设置保留。
            </DialogDescription>
          </DialogHeader>
          {remove.error && <Problem error={remove.error} />}
          <DialogFooter>
            <Button variant="ghost" disabled={remove.isPending} onClick={() => setRemoving(undefined)}>
              取消
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => removing && remove.mutate(removing.id)}
            >
              {remove.isPending ? '删除中…' : '删除'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
