import { z } from 'zod'

const deployment = z.object({ versions: z.array(z.object({ version_id: z.uuid() })).length(1, 'Expected one active Worker version to inherit network exits') })
const bindings = z.array(z.object({ name: z.string(), type: z.string() }))

export function tunnelBindings(query) {
  let current
  try {
    current = query(['deployments', 'status', '--json'])
  } catch (error) {
    if (/\[code: 10007\]|Worker "[^"]+" not found|script_not_found|The Worker [\w-]+ has no deployments\./.test(error.message))
      return ''
    throw error
  }
  const [version] = deployment.parse(current).versions
  const { resources } = query(['versions', 'view', version.version_id, '--json'])
  return bindings.parse(resources.bindings)
    .filter(({ name, type }) => type === 'vpc_network' && /^EXIT_[A-Z][A-Z0-9_]{0,31}$/.test(name) && name !== 'EXIT_DIRECT')
    .map(({ name }) => `\n[[unsafe.bindings]]\nname = "${name}"\ntype = "inherit"\n`)
    .join('')
}
