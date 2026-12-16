import { z } from 'zod'

const name = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,31}$/)
  .refine((name) => name !== 'direct')

export function tunnelBindings(env, preview) {
  const config = preview ? env.PREVIEW_MUSIC_TUNNELS : env.MUSIC_TUNNELS
  const target = preview ? z.uuid() : z.union([z.uuid(), z.literal('inherit')])
  const tunnels = z.record(name, target).parse(JSON.parse(config ?? '{}'))
  return Object.entries(tunnels)
    .map(([alias, id]) => {
      const binding = 'EXIT_' + alias.toUpperCase()
      if (id === 'inherit') return `\n[[unsafe.bindings]]\nname = "${binding}"\ntype = "inherit"\n`
      const section = preview ? 'previews.vpc_networks' : 'vpc_networks'
      return `\n[[${section}]]\nbinding = "${binding}"\ntunnel_id = "${id}"\n`
    })
    .join('')
}
