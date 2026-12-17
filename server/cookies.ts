import { z } from 'zod'

export const cookieRecord = z.object({
  name: z.string(),
  value: z.string(),
  domain: z.string(),
  path: z.string().optional(),
  secure: z.boolean().optional(),
  hostOnly: z.boolean().optional(),
  expirationDate: z.number().optional(),
})
export type BrowserCookie = z.infer<typeof cookieRecord>
export type SignedIn = (host: string) => Record<string, string>

export function cookieReader(cookies: BrowserCookie[], now = Date.now()): SignedIn {
  return (host) => {
    const matched = cookies
      .filter((cookie) => {
        const domain = cookie.domain.replace(/^\./, '').toLowerCase()
        const hostOnly = cookie.hostOnly ?? !cookie.domain.startsWith('.')
        return (
          cookie.value !== '' &&
          (cookie.path ?? '/') === '/' &&
          (cookie.expirationDate === undefined || cookie.expirationDate * 1000 > now) &&
          (host === domain || (!hostOnly && host.endsWith(`.${domain}`)))
        )
      })
      .sort((a, b) => b.domain.replace(/^\./, '').length - a.domain.replace(/^\./, '').length)
    const jar: Record<string, string> = {}
    for (const { name, value } of matched) jar[name] ??= value
    return jar
  }
}
