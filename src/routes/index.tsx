import { z } from 'zod'
import { Clients } from '@/features/clients'
import { Indexers, readIndexersState } from '@/features/indexers'
import { Overview } from '@/features/overview'
import { SearchPage } from '@/features/search'
import { Settings } from '@/features/settings'
import { quality } from '@/shared/api'

export const pages = [
  ['overview', '概览'],
  ['indexers', '索引器'],
  ['search', '搜索'],
  ['clients', '客户端'],
  ['settings', '设置'],
] as const
export type Page = (typeof pages)[number][0]
const page = z.enum(pages.map(([id]) => id) as [Page, ...Page[]])

export function readRoute(search: string) {
  const params = new URLSearchParams(search)
  return { page: page.safeParse(params.get('page') ?? 'overview').data, params }
}

export const href = (id: Page) => (id === 'overview' ? '/' : `/?page=${id}`)

export function ConsoleRoute({
  route,
  endpoint,
  name,
}: {
  route: ReturnType<typeof readRoute>
  endpoint: string
  name: string
}) {
  const { params } = route
  switch (route.page) {
    case 'overview':
      return <Overview endpoint={endpoint} />
    case 'indexers':
      return <Indexers initial={readIndexersState(params)} />
    case 'search':
      return (
        <SearchPage
          q={params.get('q')?.trim().slice(0, 160) ?? ''}
          initialSource={params.get('source') ?? ''}
          initialQuality={quality.safeParse(params.get('quality')).data ?? 'standard'}
        />
      )
    case 'clients':
      return <Clients endpoint={endpoint} />
    case 'settings':
      return <Settings name={name} />
    default:
      return (
        <div className="grid justify-items-start gap-4">
          <h1 className="text-2xl font-semibold">找不到这个页面</h1>
          <a className="text-primary hover:underline" href="/">
            回到概览
          </a>
        </div>
      )
  }
}
