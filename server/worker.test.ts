import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { beforeEach, expect, test, vi } from 'vitest'
import type { Env } from './auth'
import { type C, seal } from './auth'
import app from './worker'

const provider = vi.hoisted(() => ({
  account: vi.fn(async () => ({ externalAccountId: '123', displayName: 'Music', avatarUrl: null })),
  listPlaylists: vi.fn(async () => [{ externalId: '456' }]),
  resolve: vi.fn(async () => ({
    url: 'https://example.org/recording',
    headers: {},
    extension: 'mp3',
    contentType: 'audio/mpeg',
  })),
}))
vi.mock('./providers', async (original) => ({
  ...(await original<typeof import('./providers')>()),
  search: async () => [{ id: '42', title: 'Song & <test>', artists: ['Me'] }],
  createMusicPlatformRegistry: () => new Map([['netease', { id: 'netease', open: () => provider }]]),
}))
let env: Env['Bindings']
const origin = 'https://example.org'
const call = (path: string, body?: unknown, key = 'client', cookie = '') =>
  app.request(
    origin + path,
    {
      headers: { Authorization: `Bearer ${key}`, Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    },
    env,
  )
beforeEach(() => {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('migrations/0001_music.sql', 'utf8'))
  env = {
    DB: {
      prepare: (sql: string) => ({
        bind: (...values: string[]) => ({
          first: () => db.prepare(sql).get(...values),
          run: () => db.prepare(sql).run(...values),
        }),
        all: () => ({ results: db.prepare(sql).all() }),
      }),
    } as unknown as D1Database,
    MASTER_KEY: 'a'.repeat(64),
    ADMIN_SUB: 'owner',
    BRIDGE_KEY: 'client',
    OIDC_CLIENT_ID: 'client',
    OIDC_ISSUER: origin,
  }
})
test('[spec: music/private] deny anonymous API and wrong owner', async () => {
  for (const path of ['/api?t=caps', '/v1/sources', '/admin/sources'])
    expect((await call(path, undefined, '')).status).toBe(401)
  expect((await call('/admin/me')).status).toBe(401)
})
test('[spec: music/connect] import once and never expose the credential', async () => {
  const conn = { account: ['sensitive-cookie'] }
  for (let i = 0; i < 2; i++) expect((await call('/v1/netease/import', conn)).status).toBe(200)
  expect(provider.account).toHaveBeenCalledTimes(1)
  const sources = await (await call('/v1/sources')).text()
  expect(sources).toContain('Music')
  expect(sources).not.toContain('sensitive-cookie')
})
test('[spec: music/search] emit an escaped title and stable id', async () => {
  const feed = await (await call('/api?t=music&q=Song')).text()
  expect(feed).toContain('Song &amp; &lt;test&gt;')
  expect(feed).toContain('netease:track:42')
  expect(feed).toContain('audio/mpeg')
})
test('[spec: music/search] offer each quality as an HTTP release named by its format', async () => {
  const feed = await (await call('/api?t=music&q=Song')).text()
  const titles = [...feed.matchAll(/<title>([^<]+)<\/title>/g)].map((m) => m[1]).slice(1)
  expect(titles).toEqual([
    'Me - Song &amp; &lt;test&gt; [FLAC]',
    'Me - Song &amp; &lt;test&gt; [MP3 320]',
    'Me - Song &amp; &lt;test&gt; [MP3]',
  ])
  expect(feed).toContain('netease:track:42:lossless')
  expect(feed).toContain('audio/flac')
  expect(feed.match(/name="protocol" value="http"/g)).toHaveLength(3)
  const only = await (await call('/api?t=music&q=Song&quality=exhigh')).text()
  expect(only.match(/<item>/g)).toHaveLength(1)
  expect((await call('/api?t=music&q=Song&quality=hires')).status).toBe(400)
})
test('[spec: music/retrieve] stream authorized audio and refuse tampering', async () => {
  const feed = await (await call('/api?t=music&q=Song')).text()
  const url = new URL(feed.match(/enclosure url="([^"]+)"/)?.[1] ?? '')
  expect((await call(`${url.pathname}x`)).status).toBe(401)
  const recording = new Uint8Array(1024).fill(0x55)
  recording.set([0xff, 0xfb, 0x90, 0x64])
  const upstream = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => new Response(recording, { headers: { 'Content-Type': 'audio/mpeg' } }))
  try {
    const file = new Uint8Array(await (await call(url.pathname, undefined, '')).arrayBuffer())
    expect(new TextDecoder().decode(file.slice(0, 3))).toBe('ID3')
    expect(new TextDecoder().decode(file)).toContain('Song & <test>')
    expect(file.slice(-recording.length)).toEqual(recording)
    await call('/v1/netease/import', { account: ['secret'] })
    expect((await call(url.pathname)).status).toBe(410)
  } finally {
    upstream.mockRestore()
  }
})
test('[spec: music/library] preserve playlist ids', async () => {
  expect(await (await call('/v1/netease/playlists', { profileId: '123' })).json()).toEqual([{ externalId: '456' }])
})
test('[spec: music/admin] issue API access without granting account import', async () => {
  const cookie = `__Host-index=${await seal({ env } as C, 'owner', { name: 'Owner', sub: 'owner', exp: Date.now() / 1000 + 600 })}`
  const { key } = (await (await call('/admin/keys', {}, '', cookie)).json()) as { key: string }
  expect((await call('/api?t=caps', undefined, key)).status).toBe(200)
  expect((await call('/v1/netease/import', { account: [] }, key)).status).toBe(403)
  expect((await call('/admin/search?q=music', undefined, '', cookie)).status).toBe(200)
  expect(await (await call('/admin/keys', undefined, '', cookie)).text()).toContain(key.slice(0, 10))
})

test('[spec: music/admin] start PKCE with Workers-compatible redirect handling', async () => {
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(Response.json({ issuer: origin, authorization_endpoint: origin + '/authorize' }))
  try {
    const response = await call('/auth/login')
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toContain('code_challenge_method=S256')
    expect(fetcher).toHaveBeenCalledWith(origin + '/.well-known/openid-configuration', { redirect: 'manual' })
  } finally {
    fetcher.mockRestore()
  }
})

test('[spec: music/selection] fresh grant selects lossless and keeps platform URL private', async () => {
  const cookie =
    '__Host-index=' + (await seal({ env } as C, 'owner', { name: 'Owner', sub: 'owner', exp: Date.now() / 1000 + 600 }))
  const input = { source: 'netease', trackId: '42', quality: 'lossless' }
  expect((await call('/admin/tracks', input)).status).toBe(401)
  const response = await call('/admin/tracks', input, '', cookie)
  expect(response.status).toBe(200)
  const data = (await response.json()) as { url: string }
  expect(provider.resolve).toHaveBeenCalledWith({ trackId: '42', quality: 'lossless' })
  expect(data.url).toMatch(/^https:\/\/example\.org\/dl\//)
  expect(data.url).not.toContain('recording')
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ error: 'Access denied' }))
  try {
    expect((await call(new URL(data.url).pathname)).status).toBe(502)
  } finally {
    fetcher.mockRestore()
  }
})
