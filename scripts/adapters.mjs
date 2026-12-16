import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

const profile = z.strictObject({
  probe: z.string().max(160).optional(),
  origin: z.string().url(),
  route: z.enum(['http', 'local', 'i2p']).optional(),
  action: z.enum(['thanks', 'comment', 'login']).optional(),
  mirrors: z.literal('archive').optional(),
  optionalApiKey: z.literal(true).optional(),
  localAnonymous: z.literal(true).optional(),
  privateHash: z.literal(true).optional(),
  patches: z
    .array(
      z.strictObject({
        source: z.enum(['Jackett/Jackett', 'Prowlarr/Indexers']).optional(),
        version: z.number().int().optional(),
        path: z.string().regex(/^[\w-]+(?:\.[\w-]+)*$/),
        value: z.unknown(),
      }),
    )
    .optional(),
})
export function adapters(dir = fileURLToPath(new URL('../trackers', import.meta.url))) {
  const files = new Map(),
    pending = new Set()
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.json')) continue
    const id = file.slice(0, -5)
    const definition = profile.parse(JSON.parse(readFileSync(join(dir, file), 'utf8')))
    files.set(id, definition)
    pending.add(id)
    for (const patch of definition.patches ?? []) pending.add(patch)
  }
  function apply(input, source, version) {
    const config = files.get(input.id)
    if (!config) return { input }
    const { origin, patches, ...policy } = config
    if (input.links[0] !== origin) throw Error('Unexpected origin for ' + input.id)
    const copy = structuredClone(input)
    const original = []
    pending.delete(input.id)
    for (const patch of patches ?? []) {
      if ((patch.source && patch.source !== source) || (patch.version !== undefined && patch.version !== version))
        continue
      const keys = patch.path.split('.')
      if (
        !['search', 'download', 'login', 'settings', 'links'].includes(keys[0]) ||
        keys.some((k) => ['prototype', 'constructor', '__proto__'].includes(k))
      )
        throw Error('Invalid patch path')
      const key = keys.pop()
      let parent = copy
      for (const k of keys) {
        if (!Object.hasOwn(parent, k)) throw Error('Missing patch parent ' + patch.path)
        parent = parent[k]
      }
      if (!Object.hasOwn(parent, key) && patch.path !== 'login') throw Error('Stale patch ' + patch.path)
      original.push(parent[key])
      if (patch.value === null) delete parent[key]
      else parent[key] = structuredClone(patch.value)
      pending.delete(patch)
    }
    return { input: copy, policy, original }
  }
  function verify() {
    if (pending.size) throw Error('Unmatched site adapters: ' + JSON.stringify([...pending]))
  }
  return { apply, verify }
}
