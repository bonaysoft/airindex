import { load } from 'cheerio/slim'
import { z } from 'zod'
import { type Rule, regex, render, type Vars } from './rules'
import { type Cookies, cookieHeader, decode, encode, request, TrackerLoginError, target } from './transport'

const cookie = z
  .string()
  .max(8192)
  .regex(/^[\w.-]+=[!-:<-~]+(?:; *[\w.-]+=[!-:<-~]*)*$/)
const credential = z
  .string()
  .max(1024)
  .refine((v) => !!v.trim() && !/[\r\n]/.test(v))
const persistent = ['apikey', 'passkey', 'useragent', 'csrf_token']
export function credentialSchema(names: string[]) {
  return z.strictObject(
    Object.fromEntries(
      names.map((name) => [
        name,
        name === 'cookie'
          ? cookie
          : /^(?:useragent|2fa_?code|alt2fatoken)$/.test(name)
            ? credential.or(z.literal('')).optional()
            : credential,
      ]),
    ),
  )
}
export function addCookies(jar: Cookies, value: string) {
  for (const pair of cookie.parse(value).split(/; */)) {
    const i = pair.indexOf('=')
    jar.set(pair.slice(0, i), pair.slice(i + 1))
  }
  if (jar.size > 64) throw new TrackerLoginError()
}
function variables(values: Record<string, string | undefined>): Vars {
  return Object.fromEntries(Object.entries(values).map(([name, value]) => [`.Config.${name}`, value ?? '']))
}
function parameters(rule: Rule, inputs: Map<string, string>) {
  return [...inputs].map(([key, value]) => `${encodeURIComponent(key)}=${encode(rule, value)}`).join('&')
}
function checkErrors(rule: Rule, text: string) {
  const html = load(text)
  const raw = load('<root></root>')
  raw('root').text(text)
  for (const { selector } of rule.login!.error) {
    const literal = /^(\w+):contains\(("(?:[^"\\]|\\.)*")\)$/.exec(selector)
    if (literal) {
      const needle = JSON.parse(literal[2])
      if (
        html(literal[1])
          .toArray()
          .some((node) => html(node).text().includes(needle))
      )
        throw new TrackerLoginError()
    } else if ((selector.startsWith(':') ? raw : html)(selector).length) throw new TrackerLoginError()
  }
}
async function verifyApi(rule: Rule, jar: Cookies) {
  const login = rule.login!
  const vars = { ...rule.vars, ...jar.vars }
  const path = render(login.path!, vars, (v) => encode(rule, v))
  const params = parameters(
    rule,
    new Map(Object.entries(login.inputs).map(([name, value]) => [name, render(value, vars)])),
  )
  const href = path + (params ? (path.includes('?') ? '&' : '?') + params : '')
  const result = await request(rule, href, undefined, false, jar, undefined, true)
  const text = decode(rule, result.bytes).trim()
  checkErrors(rule, text)
  if (rule.search.paths[0].response?.type === 'xml') {
    const xml = load(text, { xml: true })
    if (!xml('rss, caps, feed').length || xml('error').length) throw new TrackerLoginError()
    return
  }
  let data: Record<string, unknown>
  try {
    data = JSON.parse(text)
  } catch {
    throw new TrackerLoginError()
  }
  if (
    !data ||
    typeof data !== 'object' ||
    data.error ||
    data.success === false ||
    data.authenticated === false ||
    /^(error|fail|failed|unauthorized)$/i.test(String(data.status ?? '')) ||
    Number(data.status) >= 400 ||
    Number(data.code) >= 400 ||
    (data.errors && Object.keys(data.errors).length) ||
    /unauthori[sz]ed|unauthenticated|forbidden|invalid (api|token)|access denied/i.test(String(data.message ?? ''))
  )
    throw new TrackerLoginError()
}

export async function session(rule: Rule, account: unknown) {
  const login = rule.login
  if (!login) return
  if (typeof account !== 'string') throw new TrackerLoginError()
  const jar: Cookies = new Map()
  try {
    const names = rule.fields.filter((k) => persistent.includes(k) && (k !== 'csrf_token' || account.startsWith('{')))
    if (login.method !== 'get') names.push('cookie')
    const { cookie, ...values } = credentialSchema(names).parse(
      account.startsWith('{') ? JSON.parse(account) : { cookie: account },
    )
    if (cookie) addCookies(jar, cookie)
    jar.vars = variables(values)
  } catch {
    throw new TrackerLoginError()
  }
  if (login.method === 'get') await verifyApi(rule, jar)
  if (login.test) {
    const path = render(login.test.path, { ...rule.vars, ...jar.vars }, (v) => encode(rule, v))
    const page = await request(rule, path, undefined, false, jar)
    const html = load(decode(rule, page.bytes))
    if ((login.method !== 'get' && !jar.size) || !html(login.test.selector).length) throw new TrackerLoginError()
    if (rule.fields.includes('csrf_token') && !jar.vars['.Config.csrf_token']) {
      const token = html('meta[name="csrf-token"]').attr('content') ?? html('input[name="_token"]').val()
      if (typeof token !== 'string' || !credential.safeParse(token).success) throw new TrackerLoginError()
      jar.vars['.Config.csrf_token'] = token
    }
  }
  return jar
}

async function submit(rule: Rule, vars: Vars) {
  const login = rule.login!
  const jar: Cookies = new Map()
  for (const value of login.cookies ?? []) addCookies(jar, value)
  const path = render(login.path!, vars, (v) => encode(rule, v))
  let action = target(rule, login.submitpath ?? path)
  const inputs = new Map<string, string>()
  const names = new Map<string, string>()
  if (login.method === 'form' || login.selectorinputs) {
    const page = await request(rule, path, undefined, false, jar, undefined, true)
    const $ = load(decode(rule, page.bytes))
    if (login.method === 'form') {
      const forms = $(login.form ?? 'form')
      const node =
        forms.length === 1
          ? forms
          : forms.filter((_, el) => $(el).find('input[type=password],input[name=password]').length > 0).first()
      if (!node.length || node.find('input[name*=captcha],.g-recaptcha,.h-captcha,.cf-turnstile').length)
        throw new TrackerLoginError()
      action = login.submitpath
        ? target(rule, login.submitpath)
        : target(rule, node.attr('action') || page.url, page.url)
      node.find('input[type=hidden][name]:not([disabled])').each((_, el) => {
        inputs.set($(el).attr('name')!, $(el).attr('value') ?? '')
      })
      if (login.selectors) {
        for (const selector of Object.keys(login.inputs)) {
          const name = node.find(selector).attr('name')
          if (!name) throw new TrackerLoginError()
          names.set(selector, name)
        }
      }
    }
    for (const [name, field] of Object.entries(login.selectorinputs ?? {})) {
      const node = $(field.selector).first()
      let value = field.attribute ? node.attr(field.attribute) : node.text()
      for (const filter of field.filters ?? []) value = value?.matchAll(regex(filter.args)).next().value?.[1]
      if (value) inputs.set(name, value)
      else if (!field.optional) throw new TrackerLoginError()
    }
  }
  if (!action) throw new TrackerLoginError()
  for (const [key, value] of Object.entries(login.inputs)) inputs.set(names.get(key) ?? key, render(value, vars))
  const result = await request(rule, action, parameters(rule, inputs), false, jar, undefined, true)
  checkErrors(rule, decode(rule, result.bytes))
  const password = vars['.Config.password'] ?? vars['.Config.pass']
  if (!jar.size || (password && [...jar.values()].some((v) => v === password || v === encode(rule, password))))
    throw new TrackerLoginError()
  return cookie.parse(cookieHeader(jar))
}

export async function authenticate(rule: Rule, input: unknown): Promise<string> {
  const login = rule.login!
  const manual = login.method !== 'get' && z.object({ cookie: z.string() }).safeParse(input).success
  const names = manual ? ['cookie', ...rule.fields.filter((k) => persistent.includes(k))] : rule.fields
  const values = credentialSchema(names).parse(input)
  const saved = Object.fromEntries(Object.entries(values).filter(([key]) => persistent.includes(key)))
  if (login.method === 'get') return JSON.stringify(saved)
  const value = values.cookie ?? (await submit(rule, { ...rule.vars, ...variables(values) }))
  return Object.keys(saved).length ? JSON.stringify({ ...saved, cookie: value }) : value
}
