import { z } from 'zod'
import type { ConnectedMusicAccount } from './ports'

const cookieValue = z.string().regex(/^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]+$/)
export const musicWebCredentials = z.object({
  accountId: z.string().regex(/^[1-9]\d{0,19}$/),
  name: z.string().max(200),
  cookies: z.record(z.string().regex(/^[a-zA-Z0-9_-]+$/), cookieValue),
  expiresAt: z.number().int().nullable(),
})
export type MusicWebCredentials = z.infer<typeof musicWebCredentials>

export function webAccount(account: MusicWebCredentials | null): ConnectedMusicAccount | null {
  if (!account || (account.expiresAt !== null && account.expiresAt <= Date.now())) return null
  return { externalAccountId: account.accountId, displayName: account.name || account.accountId, avatarUrl: null }
}

export function sessionCookies(account: MusicWebCredentials): string {
  return Object.entries(account.cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ')
}

export function decodeCookie(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
