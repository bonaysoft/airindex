import { headerRule, loginFields, loginRule } from './login.ts'
import { regex, render, type Vars } from './templates.ts'

export { regex, render, type Vars } from './templates.ts'

import { z } from 'zod'

const scalar = z.union([z.string(), z.number(), z.boolean()]).transform(String)
const inputs = z.record(z.string().regex(/^(?:[\w.[\]-]+|\$raw)$/), scalar)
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
        'validate',
        'htmldecode',
        'unwrapgroup',
        'timeparse',
      ]),
      args: z.union([scalar, z.array(scalar)]).optional(),
    }),
  )
  .default([])
const field = z.strictObject({
  case: z.record(z.string(), scalar).optional(),
  selector: z.string().optional(),
  text: scalar.optional(),
  attribute: z.string().optional(),
  remove: z.string().optional(),
  filters,
  optional: z.boolean().optional(),
  default: scalar.optional(),
})
const pathSchema = z.strictObject({
  path: z.string(),
  inputs: inputs.optional(),
  method: z.string().optional(),
  response: z
    .strictObject({ type: z.enum(['html', 'json', 'xml']), noResultsMessage: z.string().optional() })
    .optional(),
  followredirect: z.boolean().optional(),
  categories: z.array(scalar).optional(),
})
const search = z
  .strictObject({
    paths: z.array(pathSchema).min(1).max(5).optional(),
    path: z.string().optional(),
    inputs: inputs.default({}),
    keywordsfilters: filters,
    allowEmptyInputs: z.boolean().optional(),
    rows: z.strictObject({
      selector: z.string(),
      after: z.number().int().min(1).max(2).optional(),
      attribute: z.string().optional(),
      multiple: z.boolean().optional(),
      missingAttributeEqualsNoResults: z.boolean().optional(),
      dateheaders: field.optional(),
      count: z.object({ selector: z.string() }).optional(),
      filters: z
        .array(z.strictObject({ name: z.literal('andmatch'), args: z.number().min(1).max(100).optional() }))
        .optional(),
    }),
    fields: z.record(z.string(), field),
    error: z.array(z.strictObject({ selector: z.string(), message: field.optional() })).optional(),
    headers: headerRule.optional(),
  })
  .transform(({ path, paths, ...s }) => ({
    ...s,
    paths: paths ?? ((path ? [{ path }] : []) as z.output<typeof pathSchema>[]),
  }))
const detail = z.strictObject({
  headers: headerRule.optional(),
  method: z.enum(['get', 'post']).optional(),
  before: z
    .strictObject({
      path: z.string().optional(),
      pathselector: field.optional(),
      method: z.enum(['post', 'get']).default('get'),
      inputs: inputs.default({}),
    })
    .optional(),
  selectors: z.array(field).optional(),
  infohash: z
    .strictObject({ hash: field, title: field.optional(), usebeforeresponse: z.boolean().optional() })
    .optional(),
})
const mapping = z.object({ id: scalar, cat: z.string(), desc: z.string().optional() })
const definition = z.object({
  id: z.string(),
  type: z.enum(['public', 'private', 'semi-private']),
  login: loginRule.optional(),
  links: z.array(z.string()).nonempty(),
  encoding: z.string().regex(/^(?:utf-8|windows-125[01256]|windows-874|iso-8859-[12]|tis-620)$/i),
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
type Failure = 'login' | 'search' | 'download'
function publicHost(base: URL) {
  return (
    !base.port &&
    /^([a-z0-9-]+[.])+[a-z]{2,}$/.test(base.hostname) &&
    !/[.](local|internal|localhost|i2p|onion|test|invalid)$/.test(base.hostname)
  )
}
type Policy = {
  probe?: string
  route?: 'local' | 'i2p' | 'http'
  action?: 'thanks' | 'comment' | 'login'
  mirrors?: 'archive'
  optionalApiKey?: boolean
  localAnonymous?: boolean
  privateHash?: boolean
}
export function compile(input: unknown, report?: (stage: Failure, detail: string) => void, policy: Policy = {}) {
  function fail(stage: Failure, detail: string) {
    report?.(stage, detail)
    return undefined
  }
  const parsed = definition.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const key = issue.path[0]
    if (key === 'login' && issue.code === 'custom') return fail('login', '需要人工完成访客验证')
    if (key === 'login' && issue.path[1] === 'method') return fail('login', '缺少可执行的登录方法')
    return fail(
      key === 'login' || key === 'download' ? key : 'search',
      issue.path.join('.') + ' ' + ('keys' in issue ? issue.keys.join(',') : issue.code),
    )
  }
  const { id, type, links, settings, encoding, caps, search, download, requestDelay } = parsed.data
  let login = parsed.data.login
  const { route, action, mirrors, privateHash } = policy
  if (
    (type !== 'public') !== !!login &&
    !(policy.localAnonymous && route === 'local' && type === 'semi-private' && !login)
  )
    return fail('login', '缺少可验证的登录规则')
  const vars: Vars = { '.Config.sitelink': links[0], '.True': '1' }
  for (const s of settings)
    if (s.name && s.default !== undefined && ['checkbox', 'select', 'text', 'number'].includes(s.type))
      vars['.Config.' + s.name] = s.default === 'false' ? '' : s.default
  const configured = search.paths[0]?.path.replace(
    /\{\{ \.Config\.(api-?url) \}\}/g,
    (_, key) => vars['.Config.' + key] ?? '',
  )
  const api = configured?.startsWith('https://') ? URL.parse(configured) : null
  const base = URL.parse(api?.origin ?? links[0])
  if (!base || base.username || base.password) return fail('search', '站点地址无效')
  if (route) {
    if (
      base.protocol !== 'http:' ||
      base.href !== links[0] ||
      !(route === 'local'
        ? /^[a-z][a-z0-9-]+$/.test(base.hostname) && base.port
        : route === 'i2p'
          ? base.hostname.endsWith('.i2p') && !base.port
          : publicHost(base))
    )
      return fail('search', '出口与站点地址不匹配')
  } else if (base.protocol !== 'https:' || !publicHost(base)) return fail('search', '需要同源 HTTPS 站点')
  if (
    login?.method === 'form' &&
    login.test &&
    login.path &&
    URL.parse(login.path, base)?.origin !== base.origin &&
    URL.parse(login.test.path, base)?.origin === base.origin
  )
    login = loginRule.parse({ method: 'cookie', inputs: { cookie: '{{ .Config.cookie }}' }, test: login.test })
  const credentials = loginFields(login, settings)
  if (login) {
    if (login.path)
      login.path = login.path.replace(/\{\{ \.Config\.(api-?url) \}\}/g, (_, key) => vars['.Config.' + key] ?? '')
    if (!credentials.length) return fail('login', '缺少可配置的认证字段')
    for (const path of [login.test?.path, login.path, login.submitpath])
      if (path && URL.parse(path, base)?.origin !== base.origin) return fail('login', '登录地址跨域')
    if (!privateHash && (!search.fields.download || download?.infohash)) return fail('download', '缺少私有种子链接')
  } else if (
    settings.some(
      (s) =>
        s.name &&
        /^(?:apikey|password|token|cookie)$/i.test(s.name) &&
        !(policy.optionalApiKey && s.name === 'apikey' && !s.default),
    )
  )
    return fail('login', '公开站点不能携带凭据')
  if (!search.paths.length || !search.fields.title) return fail('search', '缺少路径或标题')
  if (
    !action &&
    download?.before &&
    (download.before.method !== 'get' || /comment|thanks|login/i.test(JSON.stringify(download.before)))
  )
    return fail('download', '取种前需要单独的账户操作')
  if (
    download &&
    !download.infohash &&
    !download.selectors?.length &&
    !download.method &&
    !download.before &&
    !download.headers
  )
    return fail('download', '缺少取种规则')
  if (action && (!login || !download?.before?.path)) return fail('download', '缺少授权操作定义')
  const { fields } = search
  if (!(fields.download || fields.magnet || fields.infohash)) return fail('download', '缺少交付字段')
  try {
    for (const p of search.paths) {
      const test = { ...vars, '.Keywords': 'test' }
      if (
        !['get', 'post'].includes(render(p.method ?? 'get', test)) ||
        new URL(render(p.path, test), base).origin !== base.origin
      )
        return fail('search', '不支持的请求方法或跨域路径')
    }
    function validate(v: unknown) {
      if (typeof v === 'string' && v.includes('{{')) render(v, vars)
      if (v && typeof v === 'object') for (const child of Object.values(v)) validate(child)
    }
    validate([search, download, login])
    for (const f of [
      search.keywordsfilters,
      ...Object.values(fields).map((v) => v.filters),
      ...(download?.selectors ?? []).map((v) => v.filters),
    ].flat()) {
      if (f.name === 'regexp' || f.name === 're_replace') regex(Array.isArray(f.args) ? f.args[0] : (f.args ?? ''))
    }
  } catch (e) {
    return fail('search', e instanceof SyntaxError ? '正则表达式不兼容' : '模板不能执行')
  }
  const categories =
    caps.categorymappings ?? Object.entries(caps.categories ?? {}).map(([id, cat]) => ({ id, cat, desc: id }))
  return {
    id,
    probe: policy.probe,
    route,
    action,
    mirrors,
    privateHash,
    fields: credentials,
    login,
    base: base.href,
    vars,
    encoding,
    categories,
    search,
    download,
    requestDelay,
  }
}
type Compiled = NonNullable<ReturnType<typeof compile>>
export type Rule = Omit<Compiled, 'categories'> & {
  upstream?: boolean
  name?: string
  categories: (Compiled['categories'][number] & { code: number })[]
}
export function browserSignIn(rule: Pick<Compiled, 'login' | 'fields' | 'route'>) {
  return !rule.route && !!rule.login?.test && rule.login.method !== 'get' && !rule.fields.includes('csrf_token')
}
