import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, Plus } from 'lucide-react'
import { useState } from 'react'
import { issueKey, keysQuery, removeKey } from '@/shared/api'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { CopyField, Empty, Loading, PageHeader, Problem } from '@/shared/ui/feedback'
import { guides } from './guides'

export function Clients({ endpoint }: { endpoint: string }) {
  const [revoking, setRevoking] = useState('')
  const cache = useQueryClient()
  const refresh = () => void cache.invalidateQueries({ queryKey: keysQuery.queryKey })
  const list = useQuery(keysQuery)
  const create = useMutation({ mutationFn: issueKey, gcTime: 0, onSuccess: refresh })
  const revoke = useMutation({
    mutationFn: removeKey,
    onSuccess: () => {
      setRevoking('')
      refresh()
    },
  })
  return (
    <div className="grid gap-6">
      <PageHeader
        title="客户端"
        description="媒体客户端用 Torznab 搜索这里所有启用的索引器，每个客户端用一把自己的密钥。"
      />
      <Card>
        <CardHeader>
          <CardTitle>Torznab 地址</CardTitle>
          <CardDescription>音频通过 HTTP 下载，种子和磁力链接交给 BT 客户端。</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <CopyField label="Torznab 地址" value={endpoint} />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground text-xs">
                <tr>
                  <th className="py-2 pr-4 font-medium">客户端</th>
                  <th className="py-2 pr-4 font-medium">URL</th>
                  <th className="py-2 pr-4 font-medium">API Path</th>
                  <th className="py-2 font-medium">Categories</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {guides(endpoint).map((g) => (
                  <tr key={g.client}>
                    <td className="py-2 pr-4">
                      <strong className="font-medium">{g.client}</strong>
                      <span className="text-muted-foreground ml-2 text-xs">{g.use}</span>
                    </td>
                    <td className="py-2 pr-4 font-mono text-xs">{g.url}</td>
                    <td className="py-2 pr-4 font-mono text-xs">{g.path}</td>
                    <td className="py-2 font-mono text-xs">{g.categories}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-muted-foreground text-xs">API Key 填下面创建的访问密钥。</p>
        </CardContent>
      </Card>
      <section className="grid gap-3">
        <header className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">访问密钥</h2>
          <Button disabled={create.isPending} onClick={() => create.mutate()}>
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
          <Empty title="还没有访问密钥">
            <p className="text-muted-foreground">为每个媒体客户端创建一把密钥，不用时单独撤销。</p>
          </Empty>
        ) : (
          <ul className="bg-card divide-y rounded-xl border">
            {list.data.keys.map((key) => (
              <li className="flex items-center gap-3 px-4 py-3" key={key.id}>
                <KeyRound className="text-muted-foreground size-4" aria-hidden />
                <div className="min-w-0 flex-1">
                  <strong className="font-mono text-sm font-medium">{key.id}…</strong>
                  <p className="text-muted-foreground text-xs">
                    创建于 {new Date(key.createdAt).toLocaleString('zh-CN')}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    revoke.reset()
                    setRevoking(key.id)
                  }}
                >
                  撤销
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Dialog open={!!create.data} onOpenChange={(open) => !open && create.reset()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>密钥已创建</DialogTitle>
            <DialogDescription>现在就把它填进客户端。关闭后无法再次查看。</DialogDescription>
          </DialogHeader>
          {create.data && <CopyField label="访问密钥" value={create.data.key} />}
          <DialogFooter>
            <Button onClick={() => create.reset()}>完成</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!revoking} onOpenChange={(open) => !open && !revoke.isPending && setRevoking('')}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>撤销密钥 {revoking}…？</DialogTitle>
            <DialogDescription>使用这把密钥的客户端会立即无法搜索和下载。</DialogDescription>
          </DialogHeader>
          {revoke.error && <Problem error={revoke.error} />}
          <DialogFooter>
            <Button variant="ghost" disabled={revoke.isPending} onClick={() => setRevoking('')}>
              取消
            </Button>
            <Button variant="destructive" disabled={revoke.isPending} onClick={() => revoke.mutate(revoking)}>
              {revoke.isPending ? '撤销中…' : '撤销'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
