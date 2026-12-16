import iconv from 'iconv-lite'
import { readBoundedBody } from '../providers/bounded-body'
import { type Rule, render } from './rules'

export function target(rule: Rule, value: string, relative = rule.base) {
  if (!value || value.length > 4096) return
  const url = URL.parse(value, relative)
  if (!url || url.username || url.password || url.origin !== new URL(rule.base).origin || url.protocol !== 'https:')
    return
  return url.href
}
export function magnet(value: string) {
  const url = URL.parse(value)
  if (url?.protocol !== 'magnet:' || url.host || url.pathname) return
  const xt = url.searchParams.get('xt')
  if (!xt || !/^urn:btih:(?:[a-f0-9]{40}|[a-z2-7]{32})$/i.test(xt)) return
  const name = url.searchParams.get('dn')
  return 'magnet:?xt=' + xt + (name ? '&dn=' + encodeURIComponent(name.slice(0, 256)) : '')
}
export function encode(rule: Rule, text: string) {
  if (rule.encoding === 'UTF-8') return encodeURIComponent(text)
  return Array.from(iconv.encode(text, rule.encoding), (v) => '%' + v.toString(16).padStart(2, '0')).join('')
}
export function decode(rule: Rule, bytes: Uint8Array) {
  return rule.encoding === 'UTF-8' ? new TextDecoder().decode(bytes) : iconv.decode(Buffer.from(bytes), rule.encoding)
}
export async function request(rule: Rule, href: string, body?: string, download = false) {
  let url = target(rule, href)
  const signal = AbortSignal.timeout(15000)
  for (let i = 0; url && i < 5; i++) {
    const headers = new Headers()
    if (body !== undefined) headers.set('Content-Type', 'application/x-www-form-urlencoded')
    if (rule.search.headers && target(rule, url)) {
      const { Referer, Accept } = rule.search.headers
      if (Referer?.length) {
        const ref = target(rule, render(Referer[0], rule.vars))
        if (ref) headers.set('Referer', ref)
      }
      if (Accept?.length) headers.set('Accept', Accept.join(','))
    }
    const response = await fetch(url, {
      method: body === undefined ? 'GET' : 'POST',
      body,
      headers,
      signal,
      redirect: 'manual',
      credentials: 'omit',
    })
    if (response.ok) return { bytes: await readBoundedBody(response, download ? 4194304 : 2097152), url }
    await response.body?.cancel()
    const location = response.headers.get('Location')
    if (!location || ![301, 302, 303, 307, 308].includes(response.status)) break
    if (response.status !== 307 && response.status !== 308) body = undefined
    const next = URL.parse(location, url)
    const mirror =
      download &&
      rule.base === 'https://archive.org/' &&
      next &&
      /^https:\/\/(?:ia|dn)\d+\.[a-z]{2}\.archive\.org\/\d+\/items\/[\w.-]+\/[\w.-]+_archive\.torrent$/.test(next.href)
    url = mirror ? next.href : target(rule, location, url)
  }
  throw Error('Tracker request rejected')
}
