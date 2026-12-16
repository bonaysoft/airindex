import { AsyncLocalStorage } from 'node:async_hooks'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { type C, random } from './auth'

type Tunnel = { fetch(url: string, init?: RequestInit): Promise<Response> }
type Route = { name: string; revision: string; tunnel?: Tunnel }
const active = new AsyncLocalStorage<Route>()
const direct: Route = { name: 'direct', revision: 'direct' }
const prefix = 'EXIT_'
const alias = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/)
const trace = 'https://www.cloudflare.com/cdn-cgi/trace'
const allowed = ['music.163.com', 'music.126.net', 'kuwo.cn', 'y.qq.com', 'qqmusic.qq.com', 'open.weixin.qq.com']

function binding(c: C, name: string) {
  if (name === 'direct') return
  const tunnel = (c.env as Record<string, unknown>)[prefix + alias.parse(name).toUpperCase()] as Tunnel | undefined
  if (typeof tunnel?.fetch !== 'function') throw new HTTPException(503)
  return tunnel
}
export function exits(c: C) {
  return [
    'direct',
    ...Object.keys(c.env)
      .filter((k) => /^EXIT_[A-Z][A-Z0-9_]{0,31}$/.test(k) && k !== 'EXIT_DIRECT')
      .map((k) => k.slice(prefix.length).toLowerCase())
      .sort(),
  ]
}
export async function assigned(c: C, id: string) {
  return (
    (await c.env.DB.prepare('SELECT exit_name AS name, revision FROM source_exits WHERE id=? AND deleted_at IS NULL')
      .bind(id)
      .first<{ name: string; revision: string }>()) ?? direct
  )
}
export const exitInput = z.object({ exit: alias }).strict()
export async function setExit(c: C, id: string, name: string) {
  binding(c, name)
  const now = Date.now()
  await c.env.DB.prepare(
    'INSERT INTO source_exits(id,exit_name,revision,created_at,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET exit_name=excluded.exit_name,revision=excluded.revision,updated_at=excluded.updated_at WHERE source_exits.exit_name <> excluded.exit_name',
  )
    .bind(id, name, random(), now, now)
    .run()
}
export async function withSource<T>(c: C, id: string, fn: () => Promise<T>, revision?: string) {
  const route = await assigned(c, id)
  if (revision !== undefined && revision !== route.revision) throw new HTTPException(410)
  return active.run({ ...route, tunnel: binding(c, route.name) }, fn)
}
export function currentRevision() {
  return (active.getStore() ?? direct).revision
}
export function musicFetch(input: URL | string, init?: RequestInit) {
  const tunnel = active.getStore()?.tunnel
  if (!tunnel) return fetch(input, init)
  const url = new URL(input)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !allowed.some((h) => url.hostname === h || url.hostname.endsWith('.' + h))
  )
    throw new HTTPException(403)
  return tunnel.fetch(url.href, { ...init, redirect: 'manual' })
}
export async function checkExit(c: C, name: string) {
  const tunnel = binding(c, name)
  const options = {
    redirect: 'manual' as const,
    signal: AbortSignal.timeout(10000),
    headers: { 'Cache-Control': 'no-cache' },
  }
  const response = await (tunnel ? tunnel.fetch(trace, options) : fetch(trace, options))
  if (!response.ok) {
    await response.body?.cancel()
    throw new HTTPException(502)
  }
  const text = await response.text()
  const region = /^loc=([A-Z]{2})$/m.exec(text)?.[1]
  const colo = /^colo=([A-Z]{3})$/m.exec(text)?.[1]
  if (!region || !colo) throw new HTTPException(502)
  return { region, colo }
}
