import { XMLBuilder } from 'fast-xml-parser'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { identity } from '../shared/identity'
import { type C, open, seal } from './auth'
import { type ResolvedMusicResource, type SearchTrack, search } from './providers'
import { read, session } from './sources'
import { buildMusicFileTags, type MusicFileTags, prepareMusicFile, supportsMusicFileTagging } from './tags'
import { fetchNeteaseMusicCover } from './tags/cover-loader'
export const track = z.object({
  trackId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  quality: z.enum(['standard', 'exhigh', 'lossless', 'hires']).default('standard'),
  durationMs: z.number().positive().nullable().optional(),
})
type Track = z.infer<typeof track>
type Ticket = {
  id: string
  input: Track
  generation: string
  exp: number
  title?: string
  resource?: ResolvedMusicResource
  tags?: MusicFileTags
}
async function link(c: C, data: Omit<Ticket, 'exp'>) {
  const token = await seal(c, 'track', { ...data, exp: Date.now() + 900000 })
  return new URL(`/dl/${token}`, c.req.url).href
}
export async function resolve(c: C, id: string, input: Track, title?: string) {
  const { provider, generation } = await session(c, id)
  const resource = await provider.resolve(input)
  return { ...resource, headers: {}, url: await link(c, { id, input, generation, resource, title }) }
}
export async function download(c: C) {
  const ticket = await open<Ticket>(c, 'track', c.req.param('token') ?? '')
  if (ticket.exp <= Date.now()) throw new HTTPException(410)
  const { provider, generation } = await session(c, ticket.id)
  if (generation !== ticket.generation) throw new HTTPException(410)
  const r = ticket.resource ?? (await provider.resolve(ticket.input))
  const tags = ticket.tags && supportsMusicFileTagging(r.extension) ? ticket.tags : null
  const h = new Headers({
    'Content-Type': r.contentType || 'application/octet-stream',
    'Cache-Control': 'private, no-store',
  })
  const filename = encodeURIComponent(`${ticket.title || ticket.input.trackId}.${r.extension}`).replaceAll("'", '%27')
  h.set('Content-Disposition', `attachment; filename*=UTF-8''${filename}`)
  const fetchAudio = async (range?: string) => {
    const headers = new Headers(r.headers)
    if (range) headers.set('Range', range)
    const audio = await fetch(r.url, { headers, method: c.req.method, redirect: 'manual' })
    const mime = audio.headers.get('content-type')?.split(';')[0]?.toLowerCase()
    if (!audio.ok || mime?.startsWith('text/') || mime === 'application/json' || mime === 'application/xml') {
      await audio.body?.cancel()
      throw new HTTPException(audio.status === 416 ? 416 : 502)
    }
    return audio
  }
  if (tags && c.req.method !== 'HEAD') {
    const prepared = await tagged(await fetchAudio(), r.extension, tags, h)
    if (prepared) return prepared
  }
  const audio = await fetchAudio(tags ? undefined : c.req.header('Range'))
  for (const key of tags ? [] : ['Content-Length', 'Content-Range', 'Accept-Ranges']) {
    const v = audio.headers.get(key)
    if (v) h.set(key, v)
  }
  return new Response(audio.body, { status: audio.status, headers: h })
}
async function tagged(audio: Response, extension: string, tags: MusicFileTags, headers: Headers) {
  if (!audio.body) return null
  const length = Number(audio.headers.get('Content-Length') ?? Number.NaN)
  const known = Number.isSafeInteger(length) && length >= 0 ? length : null
  const file = await prepareMusicFile(audio.body, extension, tags, known, (url) => fetchNeteaseMusicCover(url))
  if (!file.body) return null
  if (file.contentLength === null) return new Response(file.body, { status: 200, headers })
  headers.set('Content-Length', String(file.contentLength))
  const { readable, writable } = new FixedLengthStream(file.contentLength)
  void file.body.pipeTo(writable)
  return new Response(readable, { status: 200, headers })
}
const QUALITIES = { lossless: 'FLAC', exhigh: 'MP3 320', standard: 'MP3' } as const
type Offered = keyof typeof QUALITIES
async function matches(c: C) {
  const q = ['artist', 'album', 'q', 'track']
    .map((k) => c.req.query(k))
    .filter(Boolean)
    .join(' ')
    .trim()
  if (!q || q.length > 160) throw new HTTPException(400)
  const { account, generation } = await read(c, 'netease')
  return { generation, tracks: await search(account, q) }
}
function trackLink(c: C, generation: string, t: SearchTrack, quality: Track['quality']) {
  return link(c, {
    id: 'netease',
    generation,
    title: t.title,
    tags: buildMusicFileTags(t),
    input: { trackId: t.id, quality, durationMs: t.durationMs },
  })
}
export async function find(c: C) {
  const { generation, tracks } = await matches(c)
  const quality = track.shape.quality.parse(c.req.query('quality'))
  return Promise.all(
    tracks.map(async (t) => {
      const { coverUrl, release, ...listed } = t
      return { ...listed, source: 'netease', url: await trackLink(c, generation, t, quality) }
    }),
  )
}
const xml = new XMLBuilder({ ignoreAttributes: false, suppressEmptyNode: true })
const attribute = (name: string, value: string) => ({ '@_name': name, '@_value': value })
export async function index(c: C) {
  const t = c.req.query('t')
  if (t === 'caps')
    return c.body(
      xml.build({
        caps: {
          searching: {
            search: { '@_available': 'yes', '@_supportedParams': 'q' },
            'music-search': { '@_available': 'yes', '@_supportedParams': 'q,artist,album,track' },
          },
          categories: { category: { '@_id': 3000, '@_name': 'Audio' } },
        },
      }),
      200,
      { 'Content-Type': 'application/xml' },
    )
  if (t !== 'music' && t !== 'search') throw new HTTPException(400)
  const asked = c.req.query('quality')
  const qualities: Offered[] = asked
    ? [z.enum(['lossless', 'exhigh', 'standard']).parse(asked)]
    : ['lossless', 'exhigh', 'standard']
  const { generation, tracks } = await matches(c)
  const items = await Promise.all(
    tracks.flatMap((v) =>
      qualities.map(async (quality) => ({
        title: `${[v.artists.join(', '), v.title].filter(Boolean).join(' - ')} [${QUALITIES[quality]}]`,
        guid: { '@_isPermaLink': 'false', '#text': `${identity('netease', v.id)}:${quality}` },
        enclosure: {
          '@_url': await trackLink(c, generation, v, quality),
          '@_type': quality === 'lossless' ? 'audio/flac' : 'audio/mpeg',
        },
        'torznab:attr': [
          attribute('category', '3000'),
          attribute('protocol', 'http'),
          attribute('artist', v.artists.join(', ')),
          attribute('album', v.album ?? ''),
          attribute('quality', quality),
        ],
      })),
    ),
  )
  const channel = {
    title: 'Music',
    link: new URL('/', c.req.url).href,
    description: 'Music search',
    item: items,
  }
  return c.body(
    xml.build({ rss: { '@_version': '2.0', '@_xmlns:torznab': 'http://torznab.com/schemas/2015/feed', channel } }),
    200,
    { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  )
}
