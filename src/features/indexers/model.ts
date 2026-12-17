import type { Definition, Source } from '@/shared/api'
import type { Tone } from '@/shared/ui/feedback'

export type Kind = 'music' | 'public' | 'private'
export const kindNames: Record<Kind, string> = { music: '音乐', public: '公开站', private: '私有站' }

export function kindOf(source: Pick<Source, 'platform' | 'required'>): Kind {
  if (!source.platform.startsWith('bt:')) return 'music'
  return source.required ? 'private' : 'public'
}

export type Health = { tone: Tone; label: string; fix?: { label: string; href?: string } }

export function health(source: Source, exits: string[]): Health {
  if (!source.enabled) return { tone: 'off', label: '已停用' }
  if (!exits.includes(source.exit)) return { tone: 'error', label: '网络出口不可用', fix: { label: '更换出口' } }
  if (source.browserSync && !source.connected)
    return { tone: 'warn', label: '浏览器登录已失效', fix: { label: '去登录', href: source.signIn } }
  if (source.required && !source.connected) return { tone: 'warn', label: '需要连接账号', fix: { label: '连接账号' } }
  return { tone: 'ok', label: '正常' }
}

export function accountLabel(source: Source) {
  if (source.browserSync) return source.connected ? `${source.account ?? '已登录'} · 浏览器同步` : '浏览器同步 · 未登录'
  if (source.importable || source.required) return source.connected ? (source.account ?? '已连接') : '未连接账号'
  return '无需登录'
}

export const exitLabel = (exit: string) => (exit === 'direct' ? '直连' : exit)

const labels = new Map(
  Object.entries({
    username: '用户名',
    user: '用户名',
    password: '密码',
    pass: '密码',
    apikey: 'API Key',
    passkey: 'Passkey',
    cookie: 'Cookie',
    csrf_token: 'CSRF Token',
    useragent: 'User-Agent',
    pin: 'PIN',
    '2facode': '两步验证码',
    '2fa_code': '两步验证码',
    alt2fatoken: '两步验证码',
    clientid: 'Client ID',
    token: 'Token',
  }),
)
const plain = new Set(['username', 'user', 'useragent', 'clientid'])
const optional = /^(useragent|2fa_?code|alt2fatoken)$/i

export type Field = { key: string; label: string; secret: boolean; optional: boolean; long: boolean }

export function credentialFields(keys: string[]): Field[] {
  return keys.map((key) => ({
    key,
    label: labels.get(key.toLowerCase()) ?? key,
    secret: !plain.has(key.toLowerCase()),
    optional: optional.test(key),
    long: key.toLowerCase() === 'cookie',
  }))
}

export function cookieSignIn(definition: Pick<Definition, 'auth' | 'fields'>) {
  return (definition.auth === 'form' || definition.auth === 'post') && !definition.fields.includes('cookie')
}

export function signInFields(definition: Pick<Definition, 'auth' | 'fields'>, byCookie: boolean) {
  if (!byCookie) return credentialFields(definition.fields)
  return credentialFields([
    'cookie',
    ...definition.fields.filter((key) => ['apikey', 'passkey', 'useragent', 'csrf_token'].includes(key)),
  ])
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

export const directMediaHint = '歌曲文件和封面直接从平台的 CDN 下载；登录、搜索和取链接使用这个出口。'
