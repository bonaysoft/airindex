import { HTTPException } from 'hono/http-exception'
import { type MusicPlatform, musicCatalogues, type SearchTrack } from './providers'

type Definition = { id: string; name: string }
type MusicDefinition = Definition & {
  type: 'music'
  fields: string[]
  importable: boolean
  required: boolean
  probe: string
  qualities: string[]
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
const definitions = registry(musicCatalogues)
export const directory = [...definitions.values()].map((d) => ({
  id: d.id,
  name: d.name,
  type: d.type,
  ...(d.type === 'music'
    ? { importable: d.importable, fields: d.fields, required: d.required, qualities: d.qualities }
    : {}),
  browserSync: d.type === 'music' && !!d.platform.browser,
  signIn: d.type === 'music' ? d.platform.browser?.signIn : undefined,
  directMedia: d.type === 'music' && d.platform.directMediaHost ? true : undefined,
}))
export function music(id: string) {
  const definition = definitions.get(id)
  if (definition?.type !== 'music') throw new HTTPException(404)
  return definition
}
