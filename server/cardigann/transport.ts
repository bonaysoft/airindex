import { HTTPException } from 'hono/http-exception'
import iconv from 'iconv-lite'
import { privateTrackerFetch, routedTrackerFetch, TunnelError } from '../network'
import { readBoundedBody } from '../providers/bounded-body'
import { archiveMirror } from './archive'
import { headerRule } from './login'
import { type Rule, render } from './rules'

export function target(rule: Rule, value: string, relative = rule.base) {
  if (!value || value.length > 4096) return
  const url = URL.parse(value, relative)
  if (
    !url ||
    url.username ||
    url.password ||
    url.origin !== new URL(rule.base).origin ||
    (url.protocol !== 'https:' && !(rule.route && url.protocol === 'http:'))
  )
    return
  return url.href
}
export function magnet(value: string) {
  const url = URL.parse(value)
  if (url?.protocol !== 'magnet:' || url.host || url.pathname) return
  const xt = url.searchParams.get('xt')
  if (!xt || !/^urn:btih:(?:[a-f0-9]{40}|[a-z2-7]{32})$/i.test(xt)) return
  const name = url.searchParams.get('dn')
  return `magnet:?xt=${xt}${name ? `&dn=${encodeURIComponent(name.slice(0, 256))}` : ''}`
}
export function encode(rule: Rule, text: string) {
  if (/^utf-?8$/i.test(rule.encoding)) return encodeURIComponent(text)
  return Array.from(iconv.encode(text, rule.encoding), (v) => `%${v.toString(16).padStart(2, '0')}`).join('')
}
export function decode(rule: Rule, bytes: Uint8Array) {
  return /^utf-?8$/i.test(rule.encoding)
    ? new TextDecoder().decode(bytes)
    : iconv.decode(Buffer.from(bytes), rule.encoding)
}
export class TrackerLoginError extends HTTPException {
  constructor() {
    super(409, { message: '站点登录失败或已过期，请重新登录。' })
  }
}
export type Cookies = Map<string, string> & { vars?: Record<string, string> }
export function cookieHeader(jar: Cookies) {
  return [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
}
function requestHeaders(rule: Rule, download: boolean, login: boolean, jar?: Cookies, vars?: Record<string, string>) {
  const headers = new Headers()
  const context = { ...rule.vars, ...vars, ...jar?.vars }
  const patterns = headerRule.parse(
    login
      ? (rule.login?.headers ?? (rule.login?.method === 'get' ? rule.search.headers : undefined) ?? {})
      : { ...rule.search.headers, ...(download ? rule.download?.headers : undefined) },
  )
  for (const [key, values] of Object.entries(patterns)) {
    const name = key.toLowerCase()
    const value = values.map((v) => render(v, context)).join(name === 'cookie' ? '; ' : ',')
    if (/[^ -~]/.test(value)) throw new TrackerLoginError()
    if (name === 'referer') {
      const ref = target(rule, value)
      if (ref) headers.set(name, ref)
    } else if (value) {
      if (!jar && !['accept', 'user-agent', 'cookie'].includes(name)) throw new TrackerLoginError()
      headers.set(name, value)
    }
  }
  if (jar?.size) headers.set('Cookie', [headers.get('cookie'), cookieHeader(jar)].filter(Boolean).join('; '))
  return headers
}

export async function request(
  rule: Rule,
  href: string,
  body?: string,
  download = false,
  jar?: Cookies,
  vars?: Record<string, string>,
  login = false,
  follow = true,
  custom?: Record<string, string>,
) {
  if (!!rule.login !== !!jar) throw new TrackerLoginError()
  let url = target(rule, href)
  const signal = AbortSignal.timeout(15000)
  for (let i = 0; url && i < 5; i++) {
    const headers = target(rule, url) ? requestHeaders(rule, download, login, jar, vars) : new Headers()
    for (const [key, value] of Object.entries(custom ?? {})) headers.set(key, value)
    if (body !== undefined && !headers.has('Content-Type'))
      headers.set('Content-Type', 'application/x-www-form-urlencoded')
    const options: RequestInit = {
      method: body === undefined ? 'GET' : 'POST',
      body,
      headers,
      signal,
      redirect: 'manual',
      credentials: 'omit',
    }
    let response: Response
    try {
      response = rule.route
        ? await routedTrackerFetch(rule.base, url, options)
        : jar
          ? await privateTrackerFetch(rule.base, url, options)
          : await fetch(url, options)
    } catch (error) {
      if (!jar && !rule.route) throw error
      if (error instanceof TunnelError) {
        error.cause = undefined
        throw error
      }
      throw Error('Tracker request failed')
    }
    if (jar) {
      if ([401, 403].includes(response.status)) {
        await response.body?.cancel()
        throw new TrackerLoginError()
      }
      for (const line of response.headers.getSetCookie()) {
        const pair = line.split(';')[0]
        const i = pair.indexOf('=')
        if (i > 0) {
          const key = pair.slice(0, i)
          const value = pair.slice(i + 1)
          if (!value || /;\s*max-age=0(?:;|$)/i.test(line)) jar.delete(key)
          else if (/^[\w.-]+$/.test(key) && /^[!-:<-~]+$/.test(value)) jar.set(key, value)
        }
      }
      if (jar.size > 64 || cookieHeader(jar).length > 8192) {
        await response.body?.cancel()
        throw new TrackerLoginError()
      }
    }
    if (response.ok)
      return {
        bytes: await readBoundedBody(response, download ? 4194304 : 2097152),
        url,
        headers: response.headers,
        status: response.status,
      }
    await response.body?.cancel()
    if (!follow && response.status >= 300 && response.status < 400)
      return { bytes: new Uint8Array(), url, headers: response.headers, status: response.status }
    const location = response.headers.get('Location')
    if (!location || ![301, 302, 303, 307, 308].includes(response.status)) break
    if (response.status !== 307 && response.status !== 308) body = undefined
    const mirror =
      !rule.route && !jar && download && rule.mirrors === 'archive'
        ? archiveMirror(rule.base, URL.parse(location, url))
        : undefined
    url = mirror ?? target(rule, location, url)
  }
  throw Error('Tracker request rejected')
}
