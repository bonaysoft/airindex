import { z } from 'zod'
import { Clients } from '../features/clients'
import { SearchPage } from '../features/search'
import { Sources } from '../features/sources'

const params = new URLSearchParams(location.search)
export const route = z.enum(['search', 'sources', 'clients']).safeParse(params.get('page') ?? 'search').data
export function ConsoleRoute({ endpoint }: { endpoint: string }) {
  if (route === 'clients') return <Clients endpoint={endpoint} />
  if (route === 'sources') return <Sources selected={params.get('source')} />
  const q = z
    .string()
    .trim()
    .max(160)
    .safeParse(params.get('q') ?? '')
  if (!route || !q.success)
    return (
      <>
        <h1>链接无效</h1>
        <a href="/" className="btn">
          返回搜索
        </a>
      </>
    )
  return <SearchPage q={q.data} />
}
