import { load } from 'cheerio'
import { z } from 'zod'
import { privateTrackerFetch } from './network'

const origin = 'https://mypikpak.com'
const ref = z.number().int().nonnegative()
const summary = z.object({ share_status: ref, file_num: ref, files: ref, expiration_left_seconds: ref })
const entry = z.object({ id: ref, kind: ref })

export async function pikpakListing(code: string, pwd: string, signal: AbortSignal) {
  const path = '/s/' + code
  const page = new URL(path, origin)
  if (pwd) page.searchParams.set('pass_code', pwd)
  const get = (url: URL) => privateTrackerFetch(origin, url.href, { signal, credentials: 'omit' })
  let response = await get(page)
  if ([301, 302, 307, 308].includes(response.status)) {
    await response.body?.cancel()
    const location = response.headers.get('location')
    if (!location) return false
    const next = new URL(location, page)
    if (
      next.origin !== origin ||
      !next.pathname.startsWith(path + '/') ||
      !/^[\w-]+$/.test(next.pathname.slice(path.length + 1))
    )
      return false
    response = await get(next)
  }
  if (response.status !== 200) {
    await response.body?.cancel()
    return false
  }
  const $ = load(await response.text())
  const table = z.array(z.unknown()).parse(JSON.parse($('script#__NUXT_DATA__[type="application/json"]').text()))
  const root = z.object({ path: ref, data: ref }).parse(table[0])
  const route = z.string().parse(table[root.path]).split('?')[0]
  if (route !== path && !route.startsWith(path + '/')) return false
  const [, data] = z.tuple([z.literal('ShallowReactive'), ref]).parse(table[root.data])
  const queries = z.record(z.string(), ref).parse(table[data])
  for (const index of Object.values(queries)) {
    const parsed = summary.safeParse(table[index])
    if (!parsed.success) continue
    const info = parsed.data
    const seconds = Number(table[info.expiration_left_seconds])
    if (table[info.share_status] !== 'OK' || !(Number(table[info.file_num]) > 0) || !(seconds === -1 || seconds > 0))
      return false
    return z
      .array(ref)
      .parse(table[info.files])
      .some((i) => {
        const file = entry.parse(table[i])
        return (
          z.string().trim().min(1).safeParse(table[file.id]).success &&
          ['drive#file', 'drive#folder'].includes(String(table[file.kind]))
        )
      })
  }
  return false
}
