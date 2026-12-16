import { load } from 'cheerio/slim'
import { XMLValidator } from 'fast-xml-parser'
import { z } from 'zod'
import { digest } from '../auth'
import type { Release } from './index'
import type { Rule, Vars } from './rules'
import { validateTorrent } from './torrent'
import { type Cookies, magnet, request, TrackerLoginError, target } from './transport'

const accountSchema = z.strictObject({ apikey: z.string().regex(/^[!-~]{1,1024}$/) })
function apiKey(account: unknown) {
  try {
    return accountSchema.parse(JSON.parse(String(account))).apikey
  } catch {
    throw new TrackerLoginError()
  }
}

async function xml(rule: Rule, jar: Cookies, key: string, params: Vars) {
  const url = new URL(rule.base)
  url.search = new URLSearchParams({ ...params, apikey: key }).toString()
  const { bytes } = await request(rule, url.href, undefined, false, jar, undefined, false, false)
  const body = new TextDecoder().decode(bytes)
  if (/<!DOCTYPE/i.test(body) || XMLValidator.validate(body) !== true) throw Error('Invalid Torznab XML')
  const $ = load(body, { xml: true })
  if ($('error').length) throw new TrackerLoginError()
  return $
}

function cleanMagnet(value: string) {
  return magnet(value)?.split('&')[0]
}

function downloadUrl(rule: Rule, value: string) {
  const href = target(rule, value)
  if (!href) return
  const url = new URL(href)
  const path = new URL(rule.base).pathname
  const jackett = /^(.*)\/api\/v2\.0\/indexers\/([^/]+)\/results\/torznab\/api\/?$/.exec(path)
  const expected = jackett ? `${jackett[1]}/dl/${jackett[2]}` : path.replace(/\/api\/?$/, '/download')
  if (url.hash || url.pathname.replace(/\/$/, '') !== expected) return
  for (const name of [...url.searchParams.keys()]) if (/^(jackett_)?apikey$/i.test(name)) url.searchParams.delete(name)
  return { url, parameter: jackett ? 'jackett_apikey' : 'apikey' }
}

function number(value?: string, decimal = false) {
  if (value && /^\d+(?:\.\d+)?$/.test(value) && (decimal ? Number.isFinite(+value) : Number.isSafeInteger(+value)))
    return +value
}

function unsafeTitle(title: string, host: string, secrets: string[]) {
  if (!title || title.length > 512) return true
  const decoded = title.replace(/%[a-f0-9]{2}/gi, (code) => String.fromCharCode(parseInt(code.slice(1), 16)))
  return [title, decoded].some(
    (value) =>
      /https?:|magnet:|\/\/|(?:api_?key|passkey|token|auth|secret)=/i.test(value) ||
      value.toLowerCase().includes(host) ||
      secrets.some((secret) => value.includes(secret)),
  )
}

function matches(requested: number[], code: number) {
  return !requested.length || requested.includes(code) || requested.includes(code - (code % 1000))
}

export async function upstreamSearch(
  rule: Rule,
  account: unknown,
  q: string,
  cat: number[],
  probe: boolean,
  query: Vars,
): Promise<Release[]> {
  const key = apiKey(account)
  const jar: Cookies = new Map()
  const caps = await xml(rule, jar, key, { t: 'caps' })
  if (!caps.root().children('caps').find('searching > search[available="yes"]').length)
    throw Error('Torznab search unavailable')
  const codes = caps('caps > categories category, caps > categories subcat')
    .toArray()
    .map((el) => Number(caps(el).attr('id')))
  const requested = cat.filter(
    (code) => !codes.length || codes.some((id) => matches([code], id) || matches([id], code)),
  )
  if (cat.length && !requested.length) return []
  const params: Vars = { t: 'search', q }
  if (requested.length) params.cat = requested.join(',')
  const mode = query['.Query.Type']
  if (
    (mode === 'movie' || mode === 'tvsearch') &&
    caps(`caps > searching > ${mode === 'movie' ? 'movie' : 'tv'}-search[available="yes"]`).length
  ) {
    params.t = mode
    if (mode === 'tvsearch') {
      if (query['.Query.Season']) params.season = query['.Query.Season']
      if (query['.Query.Ep']) params.ep = query['.Query.Ep']
    }
  }
  const $ = await xml(rule, jar, key, params)
  const channel = $.root().children('rss').children('channel')
  if (channel.length !== 1) throw Error('Invalid Torznab feed')
  const hits = new Map<string, Release>()
  const host = new URL(rule.base).hostname
  for (const item of channel.children('item').toArray()) {
    const row = $(item)
    const text = (name: string) => row.children(name).first().text().trim()
    const title = text('title')
    if (unsafeTitle(title, host, [key, ...jar.values()])) continue
    const attrs = row.children('torznab\\:attr, newznab\\:attr')
    const attr = (name: string) => attrs.filter(`[name="${name}"]`).attr('value')
    const category = [
      ...new Set(
        [
          ...row
            .children('category')
            .toArray()
            .map((el) => $(el).text().trim()),
          ...attrs
            .filter('[name="category"]')
            .toArray()
            .map((el) => $(el).attr('value') ?? ''),
        ]
          .filter((v) => /^[1-8]\d{3}$/.test(v))
          .map(Number),
      ),
    ]
    if (requested.length && !category.some((code) => matches(requested, code))) continue
    const enclosure = row.children('enclosure')
    const links = [enclosure.attr('url'), text('link')].filter((v): v is string => !!v)
    const download = links.map((link) => downloadUrl(rule, link)?.url.href).find(Boolean)
    const privateMagnet = download
      ? undefined
      : [...links, attr('magneturl') ?? '', `magnet:?xt=urn:btih:${attr('infohash')}`].map(cleanMagnet).find(Boolean)
    const value = download ?? privateMagnet
    if (!value || value.includes(key) || value.includes(encodeURIComponent(key))) continue
    if (
      download &&
      [...new URL(download).searchParams].some(
        ([name, part]) =>
          /key|auth|pass|token|secret|session|cookie|link|path/i.test(name) && part.length >= 4 && title.includes(part),
      )
    )
      continue
    const id = await digest(value)
    const published = Date.parse(text('pubDate'))
    const seeders = number(attr('seeders'))
    const peers = number(attr('peers'))
    hits.set(id, {
      id,
      title,
      category,
      download,
      privateMagnet,
      details: undefined,
      magnet: undefined,
      published: Number.isFinite(published) ? new Date(published).toISOString() : undefined,
      size: number(text('size') || attr('size') || enclosure.attr('length')),
      seeders,
      leechers:
        number(attr('leechers')) ??
        (peers !== undefined && seeders !== undefined && peers >= seeders ? peers - seeders : undefined),
      grabs: number(attr('grabs')),
      downloadVolumeFactor: number(attr('downloadvolumefactor'), true),
      uploadVolumeFactor: number(attr('uploadvolumefactor'), true),
      minimumRatio: number(attr('minimumratio'), true),
      minimumSeedTime: number(attr('minimumseedtime')),
    })
    if (probe || hits.size >= 300) break
  }
  return [...hits.values()]
}

export async function upstreamDeliver(rule: Rule, account: unknown, value: string): Promise<Response> {
  const key = apiKey(account)
  const uri = cleanMagnet(value)
  if (uri && !uri.includes(key)) return new Response(null, { status: 302, headers: { Location: uri } })
  const ref = downloadUrl(rule, value)
  if (!ref) throw Error('Invalid Torznab download')
  ref.url.searchParams.set(ref.parameter, key)
  const { bytes } = await request(rule, ref.url.href, undefined, true, new Map(), undefined, false, false)
  validateTorrent(bytes)
  const body = new TextDecoder().decode(bytes)
  if (body.includes(key) || body.includes(encodeURIComponent(key)) || body.includes(new URL(rule.base).origin))
    throw Error('Unsafe Torznab download')
  return new Response(bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      'Content-Type': 'application/x-bittorrent',
      'Content-Disposition': 'attachment; filename="download.torrent"',
    },
  })
}
