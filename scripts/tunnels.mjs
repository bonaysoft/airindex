import { z } from 'zod'
import { parseTrackerRoutes, tunnelAlias } from '../server/tracker-routes.ts'

export function tunnelBindings(env, preview) {
  const config = preview ? env.PREVIEW_MUSIC_TUNNELS : env.MUSIC_TUNNELS
  const target = preview ? z.uuid() : z.union([z.uuid(), z.literal('inherit')])
  const tunnels = z.record(tunnelAlias, target).parse(JSON.parse(config ?? '{}'))
  const configRoutes = preview ? env.PREVIEW_TRACKER_ROUTES : env.TRACKER_ROUTES
  const routes = parseTrackerRoutes(configRoutes ?? '{}')
  const entries = Object.entries(routes)
  for (const [, aliases] of entries)
    if (aliases.some((alias) => !Object.hasOwn(tunnels, alias))) throw Error('Unknown tunnel in TRACKER_ROUTES')
  const table = preview ? 'previews.vars' : 'vars'
  const policy = !preview || entries.length
    ? `\n[${table}.TRACKER_ROUTES]\n` + entries.map(([id, names]) => `"${id}" = ${JSON.stringify(names)}\n`).join('')
    : ''
  return (
    policy +
    Object.entries(tunnels)
      .map(([alias, id]) => {
        const binding = 'EXIT_' + alias.toUpperCase()
        if (id === 'inherit') return `\n[[unsafe.bindings]]\nname = "${binding}"\ntype = "inherit"\n`
        const section = preview ? 'previews.vpc_networks' : 'vpc_networks'
        return `\n[[${section}]]\nbinding = "${binding}"\ntunnel_id = "${id}"\n`
      })
      .join('')
  )
}
