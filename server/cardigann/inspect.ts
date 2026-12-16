import { isAlias, isNode, parseDocument, visit } from 'yaml'
import { z } from 'zod'

function directives(keys: string) {
  return z.strictObject(Object.fromEntries(keys.split(' ').map((key) => [key, z.unknown().optional()])))
}
const filters = z.array(
  z.strictObject({
    name: z.enum([
      'andmatch',
      'append',
      'base64decode',
      'dateparse',
      'diacritics',
      'fuzzytime',
      'htmldecode',
      'prepend',
      'querystring',
      're_replace',
      'regexp',
      'replace',
      'split',
      'timeago',
      'timeparse',
      'tolower',
      'toupper',
      'trim',
      'urldecode',
      'urlencode',
      'validate',
      'validfilename',
    ]),
    args: z.unknown().optional(),
  }),
)

function checkFilters(value: unknown) {
  if (!value || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    if ((key === 'filters' || key === 'keywordsfilters') && !filters.safeParse(child).success)
      throw Error('Unknown filter')
    checkFilters(child)
  }
}
const definition = z.strictObject({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(256),
  type: z.enum(['public', 'semi-private', 'private']),
  description: z.string(),
  language: z.string(),
  encoding: z.string(),
  links: z.array(z.string()),
  legacylinks: z.array(z.string()).optional(),
  replaces: z.array(z.string()).optional(),
  certificates: z.array(z.string()).optional(),
  followredirect: z.boolean().optional(),
  testlinktorrent: z.boolean().optional(),
  requestDelay: z.number().optional(),
  caps: directives('allowrawsearch allowtvsearchimdb categories categorymappings modes'),
  settings: z.array(z.unknown()),
  login: directives(
    'captcha cookies error form headers inputs method path selectorinputs selectors submitpath test',
  ).optional(),
  download: directives('before headers infohash method selectors').optional(),
  search: directives('allowEmptyInputs error fields headers inputs keywordsfilters path paths rows'),
})

export const maxBytes = 128 * 1024
export function inspect(bytes: Uint8Array, accept?: (definition: unknown) => boolean) {
  if (bytes.length > maxBytes) throw Error('Definition too large')
  const doc = parseDocument(new TextDecoder('utf-8', { fatal: true }).decode(bytes), {
    schema: 'core',
    prettyErrors: false,
  })
  if (doc.errors.length || doc.warnings.length) throw Error('Invalid YAML')
  let nodes = 0
  visit(doc, (_, node, path) => {
    if (++nodes > 12000 || path.length > 48 || isAlias(node) || (isNode(node) && (node.tag || node.anchor)))
      throw Error('Unsafe YAML')
  })
  const result = definition.safeParse(doc.toJS({ maxAliasCount: 0 }))
  if (!result.success)
    throw Error(
      'Invalid definition: ' +
        result.error.issues.map((i) => `${i.path.join('.')} ${i.code}${'keys' in i ? i.keys : ''}`).join(','),
    )
  checkFilters(result.data)
  const { id, name, type, login, download } = result.data
  const supported = !login && type === 'public' && accept?.(result.data)
  return {
    id,
    name,
    access: type,
    reason: supported ? 'supported' : login ? 'login' : download ? 'download' : 'search',
  } as const
}
