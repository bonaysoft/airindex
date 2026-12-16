import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Activity, Cloud, Network } from 'lucide-react'
import { useState } from 'react'
import { checkExit, exitsQuery, type SourceRoute, setSourceExit } from '../../shared/api'
import { repository } from '../../shared/config'
import { Button, Loading, Problem } from '../../shared/ui'

function exitName(id: string) {
  return id === 'direct' ? '直连 · Direct' : `隧道 · ${id}`
}

function Exit({ id }: { id: string }) {
  const check = useMutation({ mutationFn: checkExit })
  const Icon = id === 'direct' ? Cloud : Network
  return (
    <li className="summary">
      <Icon className="art" aria-hidden />
      <div>
        <strong>{exitName(id)}</strong>
        <span role="status">
          {check.data
            ? `连接成功 · 地区 ${check.data.region} · 节点 ${check.data.colo}`
            : id === 'direct'
              ? '从 Cloudflare 直接访问'
              : '从隧道所在的网络访问'}
        </span>
        {check.error && <Problem error={check.error} />}
      </div>
      <Button disabled={check.isPending} aria-label={`测试${exitName(id)}`} onClick={() => check.mutate(id)}>
        <Activity aria-hidden />
        {check.isPending ? '测试中…' : '测试'}
      </Button>
    </li>
  )
}

function Assignment({ source, exits }: { source: SourceRoute; exits: string[] }) {
  const cache = useQueryClient()
  const [draft, setDraft] = useState<string>()
  const selected = draft ?? source.exit
  const missing = !exits.includes(source.exit)
  const save = useMutation({
    mutationFn: (exit: string) => setSourceExit(source.id, exit),
    onSuccess: (_, exit) => {
      cache.setQueryData(
        exitsQuery.queryKey,
        (data) =>
          data && {
            ...data,
            sources: data.sources.map((item) => (item.id === source.id ? { ...item, exit } : item)),
          },
      )
      setDraft(undefined)
    },
  })
  const canSave = selected !== source.exit && exits.includes(selected)
  return (
    <li className="summary assignment">
      <div>
        <strong>{source.name}</strong>
        <span role="status">
          {save.isSuccess && save.variables === source.exit ? '已保存' : '当前'} · {exitName(source.exit)}
        </span>
        {missing && <p role="alert">绑定已失效，请重新选择出口。该索引器不会自动直连。</p>}
        {save.error && <Problem error={save.error} />}
      </div>
      <select
        aria-label={`${source.name}的网络出口`}
        disabled={save.isPending}
        value={selected}
        onChange={(event) => {
          save.reset()
          setDraft(event.currentTarget.value)
        }}
      >
        {!exits.includes(selected) && (
          <option disabled value={selected}>
            {selected}（不可用）
          </option>
        )}
        {exits.map((id) => (
          <option key={id} value={id}>
            {exitName(id)}
          </option>
        ))}
      </select>
      <Button
        className={canSave ? 'primary' : ''}
        disabled={!canSave || save.isPending}
        aria-label={`保存${source.name}的网络出口`}
        onClick={() => save.mutate(selected)}
      >
        {save.isPending ? '保存中…' : '保存'}
      </Button>
    </li>
  )
}

export function Exits() {
  const { data, error, refetch } = useQuery(exitsQuery)
  return (
    <>
      <h1>网络出口</h1>
      {error ? (
        <Problem error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          <section>
            <header className="row">
              <h2>可用出口</h2>
            </header>
            <ul className="panel exits">
              {data.exits.map((id) => (
                <Exit key={id} id={id} />
              ))}
            </ul>
            <p className="exit-hint">
              添加隧道时，在出口设备上运行 cloudflared，部署时绑定 Cloudflare Tunnel 即可，无需开放公网端口。{' '}
              <a
                className="text-link"
                href={`${repository}/blob/main/README.md#network-exits`}
                target="_blank"
                rel="noreferrer"
              >
                查看部署指南 ↗
              </a>
            </p>
          </section>
          <section>
            <header className="row">
              <h2>索引器分配</h2>
            </header>
            <ul className="panel">
              {data.sources.map((source) => (
                <Assignment
                  key={source.id}
                  source={source}
                  exits={source.allowedExits ?? (source.directOnly ? ['direct'] : data.exits)}
                />
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  )
}
