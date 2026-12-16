import { load } from 'cheerio/slim'
import { z } from 'zod'
import type { Rule } from './rules'
import { type Cookies, cookieHeader, decode, request, TrackerLoginError, target } from './transport'

const cookie = z
  .string()
  .max(8192)
  .regex(/^[\w.-]+=[!-:<-~]+(?:; *[\w.-]+=[!-:<-~]*)*$/)
const form = z.strictObject({
  username: z.string().trim().min(1).max(256),
  password: z
    .string()
    .min(1)
    .max(1024)
    .refine((v) => !!v.trim()),
})

async function verify(rule: Rule, jar: Cookies) {
  const test = rule.login!.test
  const page = await request(rule, test.path, undefined, false, jar)
  if (!jar.size || !load(decode(rule, page.bytes))(test.selector).length) throw new TrackerLoginError()
  return jar
}
export async function session(rule: Rule, account: unknown) {
  if (!rule.login) return
  if (typeof account !== 'string' || !cookie.safeParse(account).success) throw new TrackerLoginError()
  const jar: Cookies = new Map()
  for (const pair of account.split(/; */)) {
    const i = pair.indexOf('=')
    jar.set(pair.slice(0, i), pair.slice(i + 1))
  }
  return verify(rule, jar)
}
export async function authenticate(rule: Rule, input: unknown) {
  const login = rule.login!
  if (login.method === 'cookie') {
    const value = z.strictObject({ cookie }).parse(input)
    return value.cookie
  }
  const credentials = form.parse(input)
  const jar: Cookies = new Map()
  const page = await request(rule, login.path, undefined, false, jar)
  const $ = load(decode(rule, page.bytes))
  const node = $(login.form)
    .filter((_, el) => $(el).find('input[name=password]').length > 0)
    .first()
  const action = target(rule, node.attr('action') || page.url, page.url)
  if (!node.length || !action) throw new TrackerLoginError()
  const body = new URLSearchParams()
  node.find('input[type=hidden][name]').each((_, el) => {
    body.append($(el).attr('name')!, $(el).attr('value') ?? '')
  })
  for (const [key, value] of Object.entries(credentials)) body.set(key, value)
  const result = await request(rule, action, body.toString(), false, jar)
  const html = load(decode(rule, result.bytes))
  if (login.error.some((e) => html(e.selector).length)) throw new TrackerLoginError()
  if (!jar.size) throw new TrackerLoginError()
  return cookie.parse(cookieHeader(jar))
}
