import { HTTPException } from 'hono/http-exception'
import {
  createMusicPlatformRegistry,
  type MusicPlatform,
  type SearchTrack,
  search,
  searchKuwo,
  searchQQ,
} from './providers'

type Definition = { id: string; name: string }
type MusicDefinition = Definition & {
  type: 'music'
  platform: MusicPlatform
  search: (account: unknown, q: string) => Promise<SearchTrack[]>
}
type SiteDefinition = Definition & {
  type: 'site'
  search: (credentials: unknown, q: string) => Promise<{ title: string; url: string }[]>
}
export function registry(entries: (MusicDefinition | SiteDefinition)[]) {
  const definitions = new Map(entries.map((entry) => [entry.id, entry]))
  if (definitions.size !== entries.length) throw new Error('Duplicate indexer definition')
  return definitions
}
const platforms = createMusicPlatformRegistry()
const definitions = registry([
  { id: 'netease', name: '网易云音乐', type: 'music', platform: platforms.get('netease')!, search },
  { id: 'qqmusic', name: 'QQ 音乐', type: 'music', platform: platforms.get('qqmusic')!, search: searchQQ },
  { id: 'kuwo', name: '酷我音乐', type: 'music', platform: platforms.get('kuwo')!, search: searchKuwo },
])
export const directory = [...definitions.values()].map((d) => ({
  id: d.id,
  name: d.name,
  type: d.type,
  qr: d.type === 'music' && !!d.platform.accountAuth?.modes.includes('qr'),
}))
export function music(id: string) {
  const definition = definitions.get(id)
  if (definition?.type !== 'music') throw new HTTPException(404)
  return definition
}
