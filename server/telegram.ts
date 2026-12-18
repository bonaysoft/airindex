import { load } from 'cheerio'
import { HTTPException } from 'hono/http-exception'
import { magnet } from './cardigann/transport'
import { Problem } from './i18n'
import { privateTrackerFetch } from './network'
import { confirmed } from './share-check'

export function telegram(platform: string) {
  return /^telegram:[a-z][a-z0-9_]{4,31}$/.test(platform)
}

const hosts = new Map([
  ['pan.quark.cn', 'quark'],
  ['115.com', '115'],
  ['115cdn.com', '115'],
  ['anxia.com', '115'],
  ['alipan.com', 'aliyundrive'],
  ['aliyundrive.com', 'aliyundrive'],
  ['pan.baidu.com', 'baidu'],
  ['123pan.com', '123pan'],
  ['123pan.cn', '123pan'],
  ['123684.com', '123pan'],
  ['123865.com', '123pan'],
  ['123912.com', '123pan'],
])
type Resource = { id: string; url: string } & (
  | { delivery: 'cloudshare'; provider: string; passcode?: string }
  | { delivery: 'magnet' }
)
export type TelegramResult = Resource & { title: string; published?: string; category: number[] }
function resource(raw: string, context: string): Resource | undefined {
  const uri = magnet(raw)
  if (uri) return { delivery: 'magnet', id: uri.split('&')[0].toLowerCase(), url: uri }
  const url = URL.parse(raw)
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return
  const provider = hosts.get(url.hostname.replace(/^www\./, ''))
  const code = /^\/s\/([\w-]{3,128})\/?$/.exec(url.pathname)?.[1]
  if (!provider || !code) return
  const passcode = [
    url.searchParams.get('pwd'),
    url.searchParams.get('password'),
    url.searchParams.get('receive_code'),
    url.hash.slice(1),
    /^提取码[:：]([a-z0-9]{3,12})$/i.exec([...url.searchParams.keys()][0] ?? '')?.[1],
    /(?:提取码|访问码|密码|接收码|口令)\s*[:：]?\s*([a-z0-9]{3,12})\b/i.exec(context)?.[1],
  ].find((v) => v && /^[a-z0-9]{3,12}$/i.test(v))
  return {
    delivery: 'cloudshare',
    id: provider + ':' + code,
    provider,
    url: 'https://' + (provider === '123pan' ? 'www.123865.com' : url.hostname) + url.pathname,
    passcode: passcode ?? undefined,
  }
}

const words = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
function markers(title: string) {
  const digits = '零一二三四五六七八九十'
  return title
    .replace(
      /第(\d{1,3}|[一二三四五六七八九十])季(?:\s*第?(\d{1,4})集)?/g,
      (_, season, episode) =>
        ' S' +
        String(Number(season) || digits.indexOf(season)).padStart(2, '0') +
        (episode ? 'E' + episode.padStart(2, '0') : '') +
        ' ',
    )
    .trim()
}
export function parseChannel(html: string, q?: string) {
  const $ = load(html)
  const messages = $('.tgme_widget_message_text')
  if (!messages.length && !$('.tgme_channel_history').length) throw new HTTPException(502)
  const items: TelegramResult[] = []
  const query = words(q ?? '')
  if (q !== undefined && !query) return items
  messages.each((_, node) => {
    const message = $(node)
    const date = message.closest('.tgme_widget_message_wrap, .tgme_widget_message').find('time').attr('datetime')
    const published = date && Number.isFinite(Date.parse(date)) ? new Date(date).toUTCString() : undefined
    message.find('br').replaceWith('\n')
    message.find('a').each((_, a) => {
      const link = $(a).attr('href')
      if (link && /^(https?:|magnet:)/i.test(link)) $(a).replaceWith($('<span>').text(' ' + link + ' '))
    })
    const body = message.text()
    const lines = body
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    const heading = (line: string) =>
      line
        .split(/(?:https?:\/\/|magnet:\?|提取码|访问码|密码[:：])/i)[0]
        .replace(/^(?:名称|片名|标题)\s*[:：]\s*/, '')
        .trim()
        .slice(0, 350)
    const title = heading(lines.find((line) => !/^📅|^\d{1,2}月\d{1,2}日$/.test(line)) ?? '')
    const entries = lines
      .map((line, index) => {
        const links = [...line.matchAll(/(?:https?:\/\/|magnet:\?)[^\s<>"，。；【】（）]+/gi)]
        return { line, links, index }
      })
      .filter((entry) => entry.links.length)
    const inline = entries.filter(({ line }) => words(heading(line)).length >= 5 && !/[:：]$/.test(heading(line)))
    for (const entry of entries) {
      const { line, links, index } = entry
      const label = inline.length > 1 && inline.includes(entry) ? heading(line) : title
      if (!label || !words(label).includes(query)) continue
      const name = markers(label)
      const tv = /(?:S\d{1,4}(?:E\d+)?(?![a-z0-9])|\b\d+x\d+\b|剧集|连续剧|全\d+集|\d+季|更新至)/i.test(name)
      for (const [i, match] of links.entries()) {
        const after = line.slice(match.index + match[0].length, links[i + 1]?.index)
        const next = lines[index + 1] ?? ''
        const context = !links[i + 1] && !/https?:|magnet:/i.test(next) ? after + ' ' + next : after
        const link = resource(match[0], context.slice(0, 80))
        if (link) items.push({ ...link, title: name, published, category: [tv ? 5000 : 2000] })
      }
    }
  })
  return items
}
export async function searchChannel(platform: string, q?: string) {
  if (!telegram(platform)) throw new HTTPException(400)
  const url = 'https://t.me/s/' + platform.slice(9) + (q ? '?q=' + encodeURIComponent(q) : '')
  const response = await privateTrackerFetch('https://t.me', url, {
    signal: AbortSignal.timeout(8000),
    credentials: 'omit',
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new HTTPException(502)
  }
  return parseChannel(await response.text(), q)
}

export async function probeChannel(platform: string, q?: string) {
  const posts = await searchChannel(platform, q)
  if (posts.some((post) => post.delivery === 'magnet')) return
  const candidates = Array.from(new Map(posts.map((post) => [post.id, post])).values())
    .reverse()
    .slice(0, 6)
  for (let i = 0; i < candidates.length; i += 3) {
    const valid = await Promise.all(
      candidates.slice(i, i + 3).map((post) => post.delivery === 'cloudshare' && confirmed(post)),
    )
    if (valid.some(Boolean)) return
  }
  throw new Problem(502, 'channel_empty')
}
