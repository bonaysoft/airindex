import type { SignedIn } from '../../cookies'
import { decodeCookie, musicWebCredentials } from '../music-web-session'

const COOKIE_NAMES = ['userid', 'uid', 'sid', 'websid', 'uname', 'username', 't3']

export function kuwoFromCookies(read: SignedIn) {
  const jar = read('wapi.kuwo.cn')
  if (!jar.sid && !jar.websid) return null
  const name = [jar.uname3, jar.uname, jar.username].map((v) => (v ? decodeCookie(v).trim() : '')).find(Boolean)
  return (
    musicWebCredentials.safeParse({
      accountId: jar.userid ?? jar.uid,
      name: (name ?? '').slice(0, 200),
      cookies: Object.fromEntries(COOKIE_NAMES.filter((key) => jar[key]).map((key) => [key, jar[key]])),
      expiresAt: null,
    }).data ?? null
  )
}
