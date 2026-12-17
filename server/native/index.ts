import { categoriesOf } from '../../shared/catalog'
import { browserSignIn, type Rule } from '../cardigann/rules'
import { addCookies, credentialSchema } from '../cardigann/session'
import { type Cookies, decode, request } from '../cardigann/transport'
import { apiSites } from './api'
import { families } from './families'
import { privateSites } from './private'
import { publicSites } from './public'
import type { Adapter, Context } from './types'

export const adapters = new Map<string, Adapter>()
export const nativeRules = new Map<string, Rule>()
for (const adapter of [...families, ...apiSites, ...privateSites, ...publicSites]) {
  const { id, base, name, fields, access, categories, encoding, probe } = adapter
  const key = 'bt:NabMux:1:' + id
  if (adapters.has(key) || (access === 'public') !== !fields.length) throw Error('Invalid tracker definition: ' + id)
  adapters.set(key, adapter)
  nativeRules.set(key, {
    id,
    base,
    name,
    fields,
    probe:
      probe ??
      (categories.includes(5070)
        ? 'One Piece'
        : categories.some((c) => c >= 2000 && c < 3000)
          ? 'Matrix'
          : categories.some((c) => c >= 5000 && c < 6000)
            ? 'House'
            : categories.some((c) => c >= 3000 && c < 4000)
              ? 'Beatles'
              : 'Linux'),
    encoding: encoding ?? 'utf-8',
    categories: categories.map((code) => ({ code, id: String(code), cat: String(code) })),
    login: fields.length ? { method: fields.includes('cookie') ? 'cookie' : 'get', inputs: {}, error: [] } : undefined,
    privateHash: true,
    route: undefined,
    action: undefined,
    mirrors: undefined,
    vars: {},
    requestDelay: undefined,
    download: undefined,
    search: { paths: [], keywordsfilters: [], inputs: {}, rows: { selector: '' }, fields: {} },
  })
}
export const nativeDirectory = [...nativeRules].map(([id, r]) => ({
  id,
  name: r.name,
  type: 'site',
  access: adapters.get(id)!.access,
  home: adapters.get(id)!.base,
  categories: categoriesOf(adapters.get(id)!.categories),
  fields: r.fields,
  auth: r.login?.method,
  required: !!r.login,
  probe: r.probe,
  qualities: [],
  importable: false,
  browserSync: browserSignIn(r),
  signIn: browserSignIn(r) ? r.base : undefined,
}))
export function nativeAccount(rule: Rule, input: unknown) {
  return Object.fromEntries(Object.entries(credentialSchema(rule.fields).parse(input)).map(([k, v]) => [k, v ?? '']))
}
export function destination(adapter: Adapter, value?: string) {
  if (!value) return
  const url = URL.parse(value, adapter.base)
  if (!url || url.port || url.username || url.password || url.protocol !== 'https:' || url.href.length > 4096) return
  if (url.origin === new URL(adapter.base).origin || adapter.hosts?.includes(url.hostname)) return url.href
}
export function context(
  adapter: Adapter,
  rule: Rule,
  account: unknown,
  q = '',
  cat: number[] = [],
): Context & { secrets: Set<string> } {
  const credentials = rule.login ? nativeAccount(rule, account) : {}
  const jars = new Map<string, Cookies>()
  const jar: Cookies = new Map()
  if (credentials.cookie) addCookies(jar, credentials.cookie)
  jars.set(new URL(rule.base).origin, jar)
  const secrets = new Set([...Object.values(credentials), ...jar.values()])
  return {
    secrets,
    base: rule.base,
    q,
    cat,
    credentials,
    async request(path, options = {}) {
      const href = destination(adapter, path)
      if (!href) throw Error('Invalid tracker destination')
      const origin = new URL(href).origin
      const scoped = origin === new URL(rule.base).origin ? rule : { ...rule, base: origin + '/' }
      if (!jars.has(origin)) jars.set(origin, new Map())
      const body = options.body ?? (options.method === 'POST' ? '' : undefined)
      for (const [key, value] of Object.entries(options.headers ?? {})) {
        if (/authorization|api-key|cookie/i.test(key)) {
          secrets.add(value)
          secrets.add(value.replace(/^(?:Basic|Bearer|Token) /i, ''))
        }
      }
      const page = await request(
        scoped,
        href,
        body,
        options.download,
        rule.login ? jars.get(origin) : undefined,
        undefined,
        false,
        options.follow,
        options.headers,
      )
      for (const value of jars.get(origin)!.values()) secrets.add(value)
      return { ...page, text: options.download ? '' : decode(rule, page.bytes) }
    },
  }
}
