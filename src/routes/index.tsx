import { z } from 'zod'
import { Clients } from '../features/clients'
import { Exits } from '../features/exits'
import { SearchPage } from '../features/search'
import { Sources } from '../features/sources'
import { quality } from '../shared/api'

const params = new URLSearchParams(location.search)
export const route = z.enum(['search', 'sources', 'exits', 'clients']).safeParse(params.get('page') ?? 'search').data
export function ConsoleRoute({ endpoint }: { endpoint: string }) {
  if (route === 'exits') return <Exits />
  if (route === 'clients') return <Clients endpoint={endpoint} />
  if (route === 'sources') return <Sources selected={params.get('source')} />
  const q = z
    .string()
    .trim()
    .max(160)
    .safeParse(params.get('q') ?? '')
  const selected = quality.safeParse(params.get('quality') ?? 'standard')
  if (!route || !q.success || !selected.success)
    return (
      <>
        <h1>链接无效</h1>
        <a href="/" className="btn">
          返回搜索
        </a>
      </>
    )
  return <SearchPage q={q.data} initialQuality={selected.data} />
}
