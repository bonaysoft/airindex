import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { identity } from '../shared/identity'
import { type C, open, seal } from './auth'
import { type ResolvedMusicResource, search } from './providers'
import { read, session } from './sources'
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
}
async function link(c: C, data: Omit<Ticket, 'exp'>) {
  const token = await seal(c, 'track', { ...data, exp: Date.now() + 900000 })
  return new URL(`/dl/${token}`, c.req.url).href
}
export async function resolve(c: C, id: string, input: Track) {
  const { provider, generation } = await session(c, id)
  const resource = await provider.resolve(input)
  return { ...resource, headers: {}, url: await link(c, { id, input, generation, resource }) }
}
export async function download(c: C) {
  const ticket = await open<Ticket>(c, 'track', c.req.param('token') ?? '')
  if (ticket.exp <= Date.now()) throw new HTTPException(410)
  const { provider, generation } = await session(c, ticket.id)
  if (generation !== ticket.generation) throw new HTTPException(410)
  const r = ticket.resource ?? (await provider.resolve(ticket.input))
  const headers = new Headers(r.headers)
  const range = c.req.header('Range')
  if (range) headers.set('Range', range)
  const audio = await fetch(r.url, { headers, method: c.req.method, redirect: 'manual' })
  if (!audio.ok) {
    await audio.body?.cancel()
    throw new HTTPException(audio.status === 416 ? 416 : 502)
  }
  const h = new Headers({
    'Content-Type': r.contentType || 'application/octet-stream',
    'Cache-Control': 'private, no-store',
  })
  for (const key of ['Content-Length', 'Content-Range', 'Accept-Ranges']) {
    const v = audio.headers.get(key)
    if (v) h.set(key, v)
  }
  const filename = encodeURIComponent(`${ticket.title || ticket.input.trackId}.${r.extension}`).replaceAll("'", '%27')
  h.set('Content-Disposition', `attachment; filename*=UTF-8''${filename}`)
  return new Response(audio.body, { status: audio.status, headers: h })
}
export async function find(c: C) {
  const q = ['artist', 'album', 'q', 'track']
    .map((k) => c.req.query(k))
    .filter(Boolean)
    .join(' ')
    .trim()
  if (!q || q.length > 160) throw new HTTPException(400)
  const { account, generation } = await read(c, 'netease')
  const quality = track.shape.quality.parse(c.req.query('quality'))
  const tracks = await search(account, q)
  return Promise.all(
    tracks.map(async (t) => ({
      ...t,
      source: 'netease',
      url: await link(c, {
        id: 'netease',
        generation,
        title: t.title,
        input: { trackId: t.id, quality, durationMs: t.durationMs },
      }),
    })),
  )
}
const xmlEscape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export async function index(c: C) {
  const t = c.req.query('t')
  if (t === 'caps')
    return c.body(
      '<caps><searching><search available="yes" supportedParams="q"/><music-search available="yes" supportedParams="q,artist,album,track"/></searching><categories><category id="3000" name="Audio"/></categories></caps>',
      200,
      { 'Content-Type': 'application/xml' },
    )
  if (t !== 'music' && t !== 'search') throw new HTTPException(400)
  const items = await find(c)
  const xml = items
    .map(
      (v) =>
        '<item><title>' +
        xmlEscape(`${v.artists.join(', ')} - ${v.title}`) +
        '</title><guid isPermaLink="false">' +
        identity(v.source, v.id) +
        '</guid><enclosure url="' +
        xmlEscape(v.url) +
        '" type="audio/mpeg"/><torznab:attr name="category" value="3000"/><torznab:attr name="protocol" value="http"/></item>',
    )
    .join('')
  return c.body(
    '<rss version="2.0" xmlns:torznab="http://torznab.com/schemas/2015/feed"><channel><title>Music</title>' +
      xml +
      '</channel></rss>',
    200,
    { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  )
}
