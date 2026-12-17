import { z } from 'zod'
import { Clients } from '@/features/clients'
import { Indexers, readIndexersState } from '@/features/indexers'
import { Overview } from '@/features/overview'
import { SearchPage } from '@/features/search'
import { Settings } from '@/features/settings'
import { quality } from '@/shared/api'
import { messages } from './messages'

export const pages = ['overview', 'indexers', 'search', 'clients', 'settings'] as const
export type Page = (typeof pages)[number]
const page = z.enum(pages)
export const pageLabel = (id: Page) => messages().pages[id]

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
          <h1 className="text-2xl font-semibold">{messages().notFound}</h1>
          <a className="text-primary hover:underline" href="/">
            {messages().home}
          </a>
        </div>
      )
  }
}
