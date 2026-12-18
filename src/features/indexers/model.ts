import type { Source } from '@/shared/api'
import type { Tone } from '@/shared/ui/feedback'
import { messages } from './messages'

export type Kind = 'music' | 'public' | 'private' | 'telegram'
export const kindName = (kind: Kind) => messages().kinds[kind]

export function kindOf(source: Pick<Source, 'platform' | 'required'>): Kind {
  if (source.platform.startsWith('telegram:')) return 'telegram'
  if (!source.platform.startsWith('bt:')) return 'music'
  return source.required ? 'private' : 'public'
}

export type Health = { tone: Tone; label: string; fix?: { label: string; href?: string } }

export function health(source: Source, exits: string[]): Health {
  const { health: t, signIn, channelHealth, openSettings } = messages()
  if (!source.enabled) return { tone: 'off', label: t.off }
  if (!exits.includes(source.exit)) return { tone: 'error', label: t.exitMissing, fix: { label: t.changeExit } }
  if (source.browserSync && !source.connected)
    return { tone: 'warn', label: t.sessionExpired, fix: { label: signIn, href: source.signIn } }
  if (source.required && !source.connected) return { tone: 'warn', label: t.connectNeeded, fix: { label: t.connect } }
  if (kindOf(source) === 'telegram') {
    const state = source.channelHealth ?? 'unknown'
    return {
      tone: state === 'reachable' ? 'ok' : state === 'unreachable' ? 'error' : 'off',
      label: channelHealth[state],
      fix: state === 'unreachable' ? { label: openSettings } : undefined,
    }
  }
  return { tone: 'ok', label: t.ok }
}

export function accountLabel(source: Source) {
  const t = messages()
  if (source.browserSync)
    return source.connected ? t.account.synced(source.account ?? t.account.signedIn) : t.account.syncedOut
  if (source.importable || source.required)
    return source.connected ? (source.account ?? t.account.connected) : t.notConnected
  return t.noSignIn
}

export const exitLabel = (exit: string) => (exit === 'direct' ? messages().direct : exit)

export { instanceLabel } from '@/shared/lib/instance'

function labelOf(key: string) {
  const { username, password, twoFactor } = messages().fields
  const labels: Record<string, string> = {
    username,
    user: username,
    password,
    pass: password,
    apikey: 'API Key',
    passkey: 'Passkey',
    csrf_token: 'CSRF Token',
    useragent: 'User-Agent',
    pin: 'PIN',
    '2facode': twoFactor,
    '2fa_code': twoFactor,
    alt2fatoken: twoFactor,
    clientid: 'Client ID',
    token: 'Token',
  }
  return Object.hasOwn(labels, key) ? labels[key] : undefined
}
const plain = new Set(['username', 'user', 'useragent', 'clientid'])
const optional = /^(useragent|2fa_?code|alt2fatoken)$/i

export type Field = { key: string; label: string; secret: boolean; optional: boolean }

export function credentialFields(keys: string[]): Field[] {
  return keys
    .filter((key) => key.toLowerCase() !== 'cookie')
    .map((key) => ({
      key,
      label: labelOf(key.toLowerCase()) ?? key,
      secret: !plain.has(key.toLowerCase()),
      optional: optional.test(key),
    }))
}

export function accountFrom(fields: Field[], values: Record<string, string>) {
  const account: Record<string, string> = {}
  for (const field of fields) {
    const value = values[field.key]?.trim() ?? ''
    if (value) account[field.key] = value
  }
  return account
}

export function complete(fields: Field[], values: Record<string, string>) {
  return fields.every((field) => field.optional || !!values[field.key]?.trim())
}

export const directMediaHint = () => messages().directMedia
