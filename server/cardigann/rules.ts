import { z } from 'zod'

const scalar = z.union([z.string(), z.number(), z.boolean()]).transform(String)
const inputs = z
  .record(z.string().regex(/^(?:[\w.[\]-]+|\$raw)$/), scalar)
  .refine(
    (values) =>
      !values.$raw ||
      /^((\{\{ (?:if \.Categories|range \.Categories|else|end) \}\}|\{\{(?:\.|end)\}\}|[\w&=[\]-])+)$/.test(
        values.$raw,
      ),
  )
const filters = z
  .array(
    z.strictObject({
      name: z.enum([
        'append',
        'prepend',
        'base64decode',
        'dateparse',
        'diacritics',
        'fuzzytime',
        'timeago',
        'querystring',
        're_replace',
        'regexp',
        'replace',
        'split',
        'tolower',
        'toupper',
        'trim',
        'urldecode',
        'urlencode',
        'validfilename',
      ]),
      args: z.union([scalar, z.array(scalar)]).optional(),
    }),
  )
  .default([])
const field = z.strictObject({
  selector: z.string().optional(),
  text: scalar.optional(),
  attribute: z.string().optional(),
  remove: z.string().optional(),
  filters,
  optional: z.boolean().optional(),
  default: scalar.optional(),
})
const path = z.strictObject({
  path: z.string(),
  inputs: inputs.optional(),
  method: z.string().optional(),
  response: z.strictObject({ type: z.enum(['html', 'json', 'xml']) }).optional(),
  followredirect: z.boolean().optional(),
  categories: z.array(scalar).optional(),
})
const search = z.strictObject({
  paths: z.array(path).min(1).max(5),
  inputs: inputs.default({}),
  keywordsfilters: filters,
  allowEmptyInputs: z.boolean().optional(),
  rows: z.strictObject({
    selector: z.string(),
    after: z.literal(1).optional(),
    count: z.object({ selector: z.string() }).optional(),
    filters: z.array(z.strictObject({ name: z.literal('andmatch') })).optional(),
  }),
  fields: z.record(z.string(), field),
  error: z.array(z.strictObject({ selector: z.string() })).optional(),
  headers: z.partialRecord(z.enum(['Referer', 'Accept']), z.array(z.string())).optional(),
})
const detail = z.strictObject({
  selectors: z.array(field).optional(),
  infohash: z.strictObject({ hash: field, title: field.optional() }).optional(),
})
const mapping = z.object({ id: scalar, cat: z.string(), desc: z.string().optional() })
const test = z.strictObject({ path: z.string().min(1), selector: z.string().min(1) })
const loginRule = z.discriminatedUnion('method', [
  z.strictObject({
    method: z.literal('cookie'),
    inputs: z.strictObject({ cookie: z.literal('{{ .Config.cookie }}') }),
    test,
  }),
  z.strictObject({
    method: z.literal('form'),
    form: z.string(),
    path: z.string(),
    inputs: z.strictObject({
      username: z.literal('{{ .Config.username }}'),
      password: z.literal('{{ .Config.password }}'),
    }),
    error: z.array(z.strictObject({ selector: z.string() })).default([]),
    test,
  }),
])
const definition = z.object({
  type: z.enum(['public', 'private']),
  login: loginRule.optional(),
  links: z.array(z.string()).nonempty(),
  encoding: z.enum(['UTF-8', 'windows-1251']),
  settings: z.array(z.object({ name: z.string().optional(), type: z.string(), default: scalar.optional() })),
  requestDelay: z.number().optional(),
  caps: z.object({
    categories: z.record(z.string(), z.string()).optional(),
    categorymappings: z.array(mapping).optional(),
  }),
  search,
  download: detail.optional(),
})
export type Field = z.output<typeof field>
export type Filters = z.output<typeof filters>
export type Vars = Record<string, string>
export function regex(source: string) {
  return new RegExp(source.replace(/^\(\?i\)/, ''), source.startsWith('(?i)') ? 'gi' : 'g')
}
function expression(code: string, vars: Vars): string {
  const tokens = code.match(/"[^"]*"|[()]|[^\s()"]+/g) ?? []
  let i = 0
  function read(): string {
    const t = tokens[i++]
    if (!t) throw Error('Empty expression')
    if (t === '(') {
      const value = read()
      if (tokens[i++] !== ')') throw Error('Invalid group')
      return value
    }
    if (t.startsWith('"')) return t.slice(1, -1)
    if (
      /^\.(?:Keywords|Today\.Year|False|True|Categories|(?:Result|Config)\.[\w-]+|Query\.(?:Keywords|Q|Artist|Album|IMDBID|TVDBID|Season|Ep|Type|Title|Genre|Author))$/.test(
        t,
      )
    )
      return vars[t] ?? ''
    const args: string[] = []
    while (i < tokens.length && tokens[i] !== ')') args.push(read())
    const [a, b, c] = args
    switch (t) {
      case 'and':
        return args.every(Boolean) ? '1' : ''
      case 'or':
        return args.find(Boolean) ?? ''
      case 'eq':
        return a === b ? '1' : ''
      case 'ne':
        return a !== b ? '1' : ''
      case 'join':
        return a.split(',').join(b)
      case 're_replace':
        return a.replace(regex(b), c)
      default:
        throw Error('Unsupported expression')
    }
  }
  const result = read()
  if (i !== tokens.length) throw Error('Unexpected token')
  return result
}
export function render(pattern: string, vars: Vars, encode = (s: string) => s) {
  pattern = pattern.replace(/\{\{ range \.Categories \}\}([:&\w=[\]-]*)\{\{\.\}\}(&?)\{\{end\}\}/g, (_, start, end) =>
    (vars['.Categories'] ?? '')
      .split(',')
      .filter(Boolean)
      .map((id) => start + encode(id) + end)
      .join(''),
  )
  let output = '',
    active = true
  const parents: boolean[] = []
  for (const part of pattern.split(/({{.*?}})/s)) {
    if (!part.startsWith('{{')) {
      if (active) output += part
      continue
    }
    const code = part.slice(2, -2).trim()
    if (code.startsWith('if ')) {
      parents.push(active)
      active = !!expression(code.slice(3), vars) && active
    } else if (code === 'else') {
      if (!parents.length) throw Error('Unexpected else')
      active = parents.at(-1)! && !active
    } else if (code === 'end') {
      if (!parents.length) throw Error('Unexpected end')
      active = parents.pop()!
    } else {
      const value = expression(code, vars)
      if (active) output += encode(value)
    }
  }
  if (parents.length || output.length > 8192) throw Error('Invalid template')
  return output
}

export function compile(input: unknown) {
  const parsed = definition.safeParse(input)
  if (!parsed.success) return
  const { type, login, links, settings, encoding, caps, search, download, requestDelay } = parsed.data
  const base = URL.parse(links[0])
  if (!base || (type === 'private') !== !!login) return
  if (login) {
    if (
      !search.fields.download ||
      download?.infohash ||
      encoding !== 'UTF-8' ||
      search.paths.some((p) => p.response && p.response.type !== 'html')
    )
      return
    if (!Object.keys(login.inputs).every((key) => settings.some((s) => s.name === key))) return
    for (const path of [login.test.path, login.method === 'form' ? login.path : ''])
      if (URL.parse(path, base)?.origin !== base.origin) return
  } else if (settings.some((s) => s.name && /^(?:apikey|password|token|cookie)$/i.test(s.name))) return
  if (
    base.protocol !== 'https:' ||
    base.port ||
    base.username ||
    base.password ||
    !/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(base.hostname) ||
    /\.(local|internal|localhost|i2p|onion|test|invalid)$/.test(base.hostname)
  )
    return
  if (download && !download.infohash && !download.selectors?.length) return
  const { fields } = search
  if (!fields.title || !fields.details || !(fields.download || fields.magnet || fields.infohash)) return
  const vars: Vars = { '.Config.sitelink': base.href, '.True': '1' }
  for (const s of settings)
    if (s.name && s.default !== undefined && ['checkbox', 'select', 'text', 'number'].includes(s.type))
      vars['.Config.' + s.name] = s.default === 'false' ? '' : s.default
  try {
    for (const p of search.paths) {
      const test = { ...vars, '.Keywords': 'test' }
      if (
        !['get', 'post'].includes(render(p.method ?? 'get', test)) ||
        new URL(render(p.path, test), base).origin !== base.origin
      )
        return
    }
    function validate(v: unknown) {
      if (typeof v === 'string' && v.includes('{{')) render(v, vars)
      if (v && typeof v === 'object') for (const child of Object.values(v)) validate(child)
    }
    validate([search, download])
    for (const f of [
      search.keywordsfilters,
      ...Object.values(fields).map((v) => v.filters),
      ...(download?.selectors ?? []).map((v) => v.filters),
    ].flat()) {
      if (f.name === 'regexp' || f.name === 're_replace') regex(Array.isArray(f.args) ? f.args[0] : (f.args ?? ''))
    }
  } catch {
    return
  }
  const categories =
    caps.categorymappings ?? Object.entries(caps.categories ?? {}).map(([id, cat]) => ({ id, cat, desc: id }))
  return { login, base: base.href, vars, encoding, categories, search, download, requestDelay }
}
type Compiled = NonNullable<ReturnType<typeof compile>>
export type Rule = Omit<Compiled, 'categories'> & { categories: (Compiled['categories'][number] & { code: number })[] }
