import { z } from 'zod'

export const accessLabels = { public: '公开', 'semi-private': '半私有', private: '私有' }
export const reasons = {
  supported: '可测试并添加',
  login: '暂不支持站点登录',
  download: '暂不支持站点下载规则',
  search: '暂不支持站点搜索',
}
export const access = z.enum(['public', 'semi-private', 'private'])
export const source = z.enum(['Jackett/Jackett', 'Prowlarr/Indexers'])
const digest = z.string().regex(/^[a-f0-9]{64}$/)
export const entry = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  access,
  auth: z.enum(['form', 'cookie', 'get', 'post']).optional(),
  fields: z.array(z.string()).optional(),
  probe: z.string().optional(),
  action: z.enum(['thanks', 'comment', 'login']).optional(),
  privateHash: z.boolean().optional(),
  route: z.enum(['http', 'i2p', 'local']).optional(),
  browserSync: z.literal(true).optional(),
  diagnostic: z.string().optional(),
  source,
  revision: z.string().regex(/^[a-f0-9]{40}$/),
  version: z.number().int().nonnegative(),
  path: z.string(),
  sha256: digest,
  reason: z.enum(['login', 'download', 'search', 'supported']),
})
export type Entry = z.infer<typeof entry>
export const catalog = z.object({
  releases: z.array(
    z.object({
      source,
      revision: z.string(),
      sha256: digest,
      total: z.number(),
      duplicates: z.number(),
      supported: z.number().int().nonnegative(),
      incompatible: z.record(z.string(), z.number()),
    }),
  ),
  sites: z.array(z.array(entry).nonempty()),
})
export function matches(versions: Entry[], query: string, filter: string) {
  const needle = query.trim().toLowerCase()
  return (
    (!filter || versions[0].access === filter) &&
    versions.some(({ name, id }) => [name, id].some((value) => value.toLowerCase().includes(needle)))
  )
}

export function platformId(item: Pick<Entry, 'source' | 'version' | 'id'>) {
  return 'bt:' + item.source.split('/')[0] + ':' + item.version + ':' + item.id
}
