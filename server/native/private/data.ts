import { z } from 'zod'
import type { Context, Hit } from '../types'
import { groups } from './categories'
import { date, site } from './common'

const integer = z.coerce.number().int().nonnegative()
const dayRows = z.array(
  z.object({
    t: integer,
    c: integer,
    name: z.string(),
    size: integer,
    seeders: integer,
    leechers: integer,
    completed: integer.optional(),
    ctime: integer.optional(),
    'download-multiplier': z.coerce.number().nullish(),
  }),
)
const torrentday = site('torrentday', 'TorrentDay', 'tday.love', async ({ q, request }, ids, category) => {
  const cats = ids.length ? ids : Object.values(groups.torrentday).join(' ').split(' ')
  const page = await request(`t.json?${cats.join(';')};q=${encodeURIComponent(q)}`)
  return dayRows.parse(JSON.parse(page.text)).map((row) => ({
    title: row.name,
    details: `details.php?id=${row.t}`,
    download: `download.php/${row.t}/${row.t}.torrent`,
    category: category(String(row.c)),
    published: date(row.ctime),
    size: row.size,
    seeders: row.seeders,
    leechers: row.leechers,
    grabs: row.completed,
    downloadVolumeFactor: row['download-multiplier'] ?? 1,
  }))
})
function apiHeaders(ctx: Context) {
  return { Authorization: ctx.credentials.token, 'Content-Type': 'application/json', Referer: ctx.base }
}
const networkRows = z.object({
  data: z.array(
    z
      .tuple([
        integer,
        z.string(),
        integer,
        integer,
        z.unknown(),
        integer,
        integer,
        integer,
        z.unknown(),
        z.unknown(),
        integer,
      ])
      .rest(z.unknown()),
  ),
})
const torrentnetwork = site(
  'torrentnetwork',
  'Torrent Network',
  'tntracker.org',
  async (ctx, ids, category) => {
    const cats = ids.length ? ids : Object.values(groups.torrentnetwork).join(' ').split(' ')
    const params = new URLSearchParams({ orderC: '4', orderD: 'desc', start: '0', length: '100', cats: cats.join(',') })
    if (ctx.q) params.set('search', ctx.q)
    const page = await ctx.request(`api/browse?${params}`, { headers: apiHeaders(ctx) })
    return networkRows
      .parse(JSON.parse(page.text))
      .data.map(([cat, title, id, stamp, , size, seeders, leechers, , , bonus]) => ({
        title,
        details: `torrent/${id}`,
        download: `sdownload/${id}`,
        published: date(stamp),
        category: category(String(cat)),
        size,
        seeders,
        leechers,
        downloadVolumeFactor: bonus === 2 ? 0 : bonus === 1 ? 0.5 : 1,
      }))
  },
  {
    fields: ['token'],
    async resolve(ctx, url) {
      if (!/^\/sdownload\/\d+$/.test(new URL(url).pathname)) throw Error('Invalid Torrent Network release')
      const profile = await ctx.request('api/curuser', { headers: apiHeaders(ctx), method: 'POST', body: 'null' })
      const { passkey } = z.object({ passkey: z.string().regex(/^[A-Za-z0-9_-]+$/) }).parse(JSON.parse(profile.text))
      return `${url}/${passkey}`
    },
  },
)

const tvstore = site('tvstore', 'TV Store', 'tvstore.me', async ({ q, request }) => {
  const now = () => String(Math.floor(Date.now() / 1000))
  const endpoint = 'torrent/br_process.php?'
  const episode = /\bs(\d{1,3})(?:e(\d{1,3}))?\b/i
  const match = episode.exec(q)
  const params = new URLSearchParams({
    now: now(),
    p: '1',
    g: '0',
    c: Buffer.from(q.replace(episode, '').trim()).toString('base64'),
  })
  if (match) params.set('s', String(Number(match[1])))
  if (match?.[2]) params.set('e', match[2].padStart(2, '0'))
  const page = await request(endpoint + params)
  const values = page.text.split('\\')
  if (!/^\d+$/.test(values[2])) throw Error('Unexpected TV Store search response')
  const hits: Hit[] = []
  for (let index = 0; index < Math.min(20, Number(values[2])); index++) {
    const row = values.slice(3 + 27 * index, 30 + 27 * index)
    const id = row[2]
    if (!/^\d+$/.test(id) || row.length < 23) continue
    const files = await request(endpoint + new URLSearchParams({ func: 'getToggle', w: 'F', pg: '0', id, now: now() }))
    let title = files.text.split('\\\\')[1]?.replace(/\.\w{2,4}$/, '')
    if (!title) continue
    if (row[3].includes('évad')) title = title.replace(/(s\d+)e\d{2,3}/i, '$1')
    const category = /720[pi]|1080[pi]|2160[pi]/i.test(title) ? 5040 : /480[pi]|576[pi]|xvid/i.test(title) ? 5030 : 5000
    hits.push({
      title,
      download: `torrent/download.php?id=${id}`,
      category: [category],
      size: Number(row[11]),
      seeders: Number(row[20]),
      leechers: Number(row[21]),
      grabs: Number(row[22]),
      published: date(row[6]),
      downloadVolumeFactor: 0,
    })
  }
  return hits
})
export const dataSites = [torrentday, torrentnetwork, tvstore]
