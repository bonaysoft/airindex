import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowRight, AudioLines, KeyRound, LogOut, Network, Radio, Search } from 'lucide-react'
import { ConsoleRoute, route } from '../routes'
import { accountQuery, logout, RequestError } from '../shared/api'
import { brand, repository } from '../shared/config'
import { Loading, Problem } from '../shared/ui'

function Mark() {
  return (
    <a href="/" className="mark">
      <AudioLines aria-hidden />
      {brand}
    </a>
  )
}

export function App() {
  const { data, error, refetch } = useQuery(accountQuery)
  const leave = useMutation({ mutationFn: logout, onSuccess: () => location.replace('/') })
  if (!data) {
    const login = error instanceof RequestError && error.status === 401
    return (
      <main className="gate">
        <section className="sleeve">
          <div className="record" aria-hidden="true" />
          <Mark />
          {login ? (
            <>
              <h1>音乐索引控制台</h1>
              <a className="btn primary" href="/auth/login">
                通过 Realmroot 登录 <ArrowRight aria-hidden />
              </a>
            </>
          ) : error ? (
            <Problem error={error} retry={refetch} />
          ) : (
            <Loading />
          )}
        </section>
        <Foot />
      </main>
    )
  }
  return (
    <>
      <a className="skip" href="#main">
        跳至内容
      </a>
      <header className="top">
        <div className="wrap bar">
          <Mark />
          <nav aria-label="主导航">
            <a aria-current={route === 'search' ? 'page' : undefined} href="/">
              <Search aria-hidden />
              搜索
            </a>
            <a aria-current={route === 'sources' ? 'page' : undefined} href="/?page=sources">
              <Radio aria-hidden />
              索引器
            </a>
            <a aria-current={route === 'exits' ? 'page' : undefined} href="/?page=exits">
              <Network aria-hidden />
              网络出口
            </a>
            <a aria-current={route === 'clients' ? 'page' : undefined} href="/?page=clients">
              <KeyRound aria-hidden />
              客户端
            </a>
          </nav>
          <form
            className="profile"
            onSubmit={(event) => {
              event.preventDefault()
              leave.mutate()
            }}
          >
            <span className="avatar" aria-hidden="true">
              {data.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="truncate">{data.name}</span>
            <button
              className="btn icon"
              type="submit"
              disabled={leave.isPending}
              aria-label="退出登录"
              title="退出登录"
            >
              <LogOut aria-hidden />
            </button>
          </form>
        </div>
      </header>
      <main className="wrap body" id="main">
        {leave.error && <Problem error={leave.error} />}
        <ConsoleRoute endpoint={data.endpoint} />
      </main>
      <Foot />
    </>
  )
}

function Foot() {
  return (
    <footer className="wrap">
      <a href={repository} target="_blank" rel="noreferrer">
        查看源代码 ↗
      </a>
    </footer>
  )
}
