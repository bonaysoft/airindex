import { queryOptions } from '@tanstack/react-query'
import { z } from 'zod'

export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
) {
  const response = await fetch(path, {
    method,
    signal,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: method === 'GET' ? {} : { 'content-type': 'application/json' },
    body: method === 'POST' || method === 'PUT' ? JSON.stringify(body ?? {}) : undefined,
  })
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = z.object({ detail: z.string().max(220) }).safeParse(data)
    throw new RequestError(response.status, detail.success ? detail.data.detail : '请求失败，请重试。')
  }
  const result = schema.safeParse(data)
  if (!result.success) throw new Error('无法读取服务器响应。请刷新后重试。')
  return result.data
}

const me = z.object({ name: z.string(), endpoint: z.string() })
export const accountQuery = queryOptions({
  queryKey: ['me'],
  queryFn: ({ signal }) => request('/admin/me', me, 'GET', undefined, signal),
})
export const quality = z.enum(['standard', 'exhigh', 'lossless', 'hires'])
export type Quality = z.infer<typeof quality>
const capabilities = {
  probe: z.string().optional(),
  allowedExits: z.array(z.string()).optional(),
  route: z.enum(['http', 'local', 'i2p']).optional(),
  action: z.enum(['thanks', 'comment', 'login']).optional(),
  auth: z.enum(['get', 'post', 'form', 'cookie']).optional(),
  importable: z.boolean(),
  fields: z.array(z.string()),
  required: z.boolean(),
  qualities: z.array(quality),
}
const source = z.object({
  ...capabilities,
  id: z.string().min(1),
  name: z.string(),
  platform: z.string(),
  exit: z.string(),
  enabled: z.boolean(),
  connected: z.boolean(),
  probeOnConnect: z.boolean().optional(),
  account: z.string().nullish(),
  search: z.boolean(),
  qr: z.boolean().optional(),
})
export type Source = z.infer<typeof source>
const definition = z.object({
  ...capabilities,
  id: z.string(),
  name: z.string(),
  type: z.enum(['music', 'site']),
  qr: z.boolean(),
})
export type Definition = z.infer<typeof definition>
const sources = z.object({
  routes: z.record(z.string(), z.array(z.string())).default({}),
  sources: z.array(source),
  directory: z.array(definition),
  exits: z.array(z.string()),
})
export const testIndexer = (input: {
  platform: string
  name: string
  exit: string
  account?: unknown
  probe?: string
  login?: string
}) => request('/admin/indexer-tests', z.object({ token: z.string() }), 'POST', input)
export const diagnoseIndexer = (id: string, probe?: string) =>
  request(
    '/admin/indexer-tests',
    z.object({ id: z.string(), exit: z.string(), region: z.string().optional(), colo: z.string().optional() }),
    'POST',
    { id, probe },
  )
export const saveIndexer = (token: string) => request('/admin/indexers', source, 'POST', { token })
export const updateIndexer = (id: string, name: string, enabled: boolean) =>
  request(`/admin/indexers/${encodeURIComponent(id)}`, source, 'PUT', { name, enabled })
export const removeIndexer = (id: string) => request(`/admin/indexers/${encodeURIComponent(id)}`, z.unknown(), 'DELETE')
export const sourcesQuery = queryOptions({
  queryKey: ['sources'],
  queryFn: ({ signal }) => request('/admin/sources', sources, 'GET', undefined, signal),
})

const downloadUrl = z.string().refine((value) => {
  if (!URL.canParse(value, location.origin)) return false
  const url = new URL(value, location.origin)
  return url.origin === location.origin && url.protocol === location.protocol && url.pathname.startsWith('/dl/')
})
const track = z.object({
  id: z.string(),
  title: z.string(),
  artists: z.array(z.string()),
  album: z.string().nullish(),
  details: z.url({ protocol: /^https$/ }).optional(),
  delivery: z.enum(['torrent', 'magnet']).optional(),
  resolution: z.string().optional(),
  category: z.array(z.number()).optional(),
  size: z.number().optional(),
  published: z.string().optional(),
  seeders: z.number().optional(),
  leechers: z.number().optional(),
  requiresAction: z.enum(['thanks', 'comment', 'login']).optional(),
  downloadVolumeFactor: z.number().optional(),
  uploadVolumeFactor: z.number().optional(),
  durationMs: z.number().nullish(),
  source: z.string(),
  platform: z.string(),
  qualities: z.array(quality),
  url: downloadUrl.optional(),
})
export type Track = z.infer<typeof track>
export async function resolveTrack(item: Pick<Track, 'url'>, selected: Quality) {
  if (!item.url) throw new RequestError(409, '暂无授权下载。')
  const token = new URL(item.url, location.origin).pathname.slice('/dl/'.length)
  return request('/admin/tracks', z.object({ url: downloadUrl }), 'POST', { token, quality: selected })
}

const results = z.object({
  items: z.array(track),
  failed: z.array(z.string()),
  expired: z.array(z.string()).default([]),
  tunnelFailures: z.array(z.string()),
})
export const searchQuery = (q: string, source = '') =>
  queryOptions({
    queryKey: ['tracks', q, source],
    enabled: !!q,
    queryFn: ({ signal }) =>
      request(
        `/admin/search?${new URLSearchParams(source ? { q, indexer: source } : { q })}`,
        results,
        'GET',
        undefined,
        signal,
      ),
  })

const keys = z.object({ keys: z.array(z.object({ id: z.string(), createdAt: z.string() })) })
export const keysQuery = queryOptions({
  queryKey: ['keys'],
  queryFn: ({ signal }) => request('/admin/keys', keys, 'GET', undefined, signal),
})
export const issueKey = () => request('/admin/keys', z.object({ key: z.string().min(1) }), 'POST')
export const removeKey = (id: string) => request(`/admin/keys/${encodeURIComponent(id)}`, z.unknown(), 'DELETE')
const path = (id: string) => `/admin/sources/${encodeURIComponent(id)}`
export const disconnect = (id: string) => request(path(id), z.unknown(), 'DELETE')
export const importSource = (id: string, account: unknown, probe?: string) =>
  request(`${path(id)}/import`, z.unknown(), 'POST', { account, probe })
const auth = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('pending'),
    state: z.string(),
    challenge: z.object({
      type: z.literal('qr'),
      url: z.string(),
      format: z.literal('image').optional(),
      purpose: z.enum(['login', 'verification']),
      progress: z.enum(['waiting_scan', 'waiting_confirmation']),
    }),
  }),
  z.object({ status: z.literal('connected'), login: z.string().optional() }),
  z.object({ status: z.literal('expired') }),
  z.object({ status: z.literal('failed') }),
])
export const startAuth = (id: string, signal: AbortSignal, exit?: string) =>
  exit
    ? request('/admin/indexer-logins', auth, 'POST', { platform: id, exit }, signal)
    : request(`${path(id)}/auth`, auth, 'POST', {}, signal)
function delay(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    function cancel() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    }, 2500)
    signal.addEventListener('abort', cancel, { once: true })
  })
}

export async function pollAuth(id: string, state: string, signal: AbortSignal, exit?: string) {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted()
    try {
      if (exit) return await request('/admin/indexer-logins', auth, 'POST', { platform: id, exit, state }, signal)
      return await request(`${path(id)}/poll`, auth, 'POST', { state }, signal)
    } catch (error) {
      if (attempt >= 2 || !(error instanceof RequestError) || ![502, 503, 504].includes(error.status)) throw error
      await delay(signal)
    }
  }
}
export const logout = () => request('/auth/logout', z.object({ ok: z.literal(true) }), 'POST')

const exit = z.string().min(1)
const sourceRoute = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  exit,
  allowedExits: z.array(z.string()).optional(),
  directOnly: z.boolean().optional(),
})
export type SourceRoute = z.infer<typeof sourceRoute>
const network = z.object({
  exits: z.array(exit).refine((ids) => ids.includes('direct')),
  sources: z.array(sourceRoute),
})
export const exitsQuery = queryOptions({
  queryKey: ['exits'],
  queryFn: ({ signal }) => request('/admin/exits', network, 'GET', undefined, signal),
})
export function setSourceExit(source: string, exit: string) {
  return request(`/admin/exits/${encodeURIComponent(source)}`, z.object({ ok: z.literal(true) }), 'POST', { exit })
}
export function checkExit(exit: string) {
  return request(
    '/admin/exits/check',
    z.object({ region: z.string().regex(/^[A-Z]{2}$/), colo: z.string().regex(/^[A-Z]{3}$/) }),
    'POST',
    { exit },
  )
}
