import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { type C, digest, type Env, open, seal } from '../auth'
import app from '../worker'
import { performAction } from './actions'
import type { Rule } from './rules'

const tracker = vi.hoisted(() => ({
  base: 'https://tracker.invalid/',
  id: 'synthetic',
  name: '测试站',
  encoding: 'utf-8',
  action: 'comment',
  fields: ['cookie'],
  login: { method: 'cookie' },
  search: {},
  vars: { '.Config.thankyou': 'default-comment' },
  download: {
    before: {
      path: 'comment.php',
      method: 'post',
      inputs: { tid: '{{ .DownloadUri.Query.id }}', text: '{{ .Config.thankyou }}' } as Record<string, string>,
    },
  },
}))
vi.mock('../../artifacts/rules.json', () => ({ default: { 'bt:Jackett:0:synthetic': tracker } }))
vi.mock('../search', () => ({
  matches: async () => ({
    failed: [],
    hits: [
      {
        source: 'one',
        generation: 'g',
        revision: 'r',
        platform: 'bt:Jackett:0:synthetic',
        track: {
          id: 'item',
          title: '<script>test</script>',
          category: [2000],
          download: 'https://tracker.invalid/download?id=7',
          privateMagnet: 'private-value',
        },
      },
    ],
  }),
}))
const origin = 'https://index.invalid'
const torrent = 'd4:infod6:lengthi1e4:name1:x12:piece lengthi1e6:pieces20:12345678901234567890ee'
const upstream = vi.fn(
  async (url: string, _init: RequestInit) => new Response(url.endsWith('comment.php') ? 'ok' : torrent),
)
let db: DatabaseSync
let env: Env['Bindings']
let cookie: string
let url: string
beforeEach(async () => {
  vi.stubGlobal('fetch', upstream.mockReset())
  db = new DatabaseSync(':memory:')
  for (const name of [
    '0001_music',
    '0002_source_exits',
    '0003_indexers',
    '0004_indexer_approvals',
    '0006_drop_indexer_names',
    '0008_client_protocols',
  ])
    db.exec(readFileSync(`migrations/${name}.sql`, 'utf8'))
  env = {
    DB: {
      prepare: (sql: string) => ({
        bind: (...args: string[]) => ({ first: () => db.prepare(sql).get(...args) }),
      }),
    } as unknown as D1Database,
    MASTER_KEY: 'a'.repeat(64),
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: 'test password',
  }
  const c = { env } as C
  const login = await app.request(
    origin + '/auth/login',
    {
      method: 'POST',
      headers: { Origin: origin },
      body: JSON.stringify({ username: 'admin', password: 'test password' }),
    },
    env,
  )
  cookie = login.headers.get('set-cookie')!.split(';')[0]
  db.prepare("INSERT INTO indexers VALUES ('one','bt:Jackett:0:synthetic','enabled',?,'g','direct','r',0,0,NULL)").run(
    await seal(c, 'source:one', { account: 'sid=test', profile: { externalAccountId: await digest(tracker.base) } }),
  )
  url = await issue()
})
async function issue() {
  const results = await app.request(`${origin}/admin/search`, { headers: { cookie } }, env)
  const { items } = (await results.json()) as { items: { url: string; requiresAction: string }[] }
  expect(items[0].requiresAction).toBe(tracker.action)
  expect(JSON.stringify(items)).not.toContain('private-value')
  return items[0].url
}
afterEach(() => {
  db.close()
  vi.unstubAllGlobals()
})
function submit(body = 'action=comment&comment=hello%26world', from = origin, session = cookie) {
  return app.request(
    url,
    {
      method: 'POST',
      headers: { Origin: from, Cookie: session, 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    },
    env,
  )
}
test('[spec: cardigann/actions] automatic clients and cross-origin forms cannot authorize an action', async () => {
  db.prepare("INSERT INTO client_keys(id,digest,created_at,updated_at) VALUES('k',?,0,0)").run(await digest('key'))
  const xml = await app.request(`${origin}/api?t=search&apikey=key`, {}, env)
  expect(await xml.text()).toContain('name="requiresaction" value="comment"')
  const page = await app.request(url, {}, env)
  expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
  const body = await page.text()
  expect(body).toContain('测试站')
  expect(body).toContain('tracker.invalid')
  expect(body).toContain('Confirm: post a comment')
  expect(body).not.toMatch(/<script>|default-comment|sid=test/)
  // [spec: language/server-messages]
  const english = await (await app.request(url, { headers: { 'Accept-Language': 'en-US,en;q=0.9' } }, env)).text()
  expect(english).toContain('<html lang="en">')
  const chosen = await (
    await app.request(url, { headers: { Cookie: 'locale=zh', 'Accept-Language': 'en-US' } }, env)
  ).text()
  expect(chosen).toContain('<html lang="zh-CN">')
  expect(chosen).toContain('确认发表评论')
  const browser = await (await app.request(url, { headers: { 'Accept-Language': 'zh-CN,zh;q=0.9' } }, env)).text()
  expect(browser).toContain('确认发表评论')
  expect((await submit(undefined, origin, '')).status).toBe(401)
  expect((await submit(undefined, 'https://other.invalid')).status).toBe(403)
  expect((await submit('action=thanks')).status).toBe(403)
  expect((await submit('action=comment&comment=+')).status).toBe(400)
  expect((await submit('action=comment&action=thanks&comment=a')).status).toBe(400)
  expect(upstream).not.toHaveBeenCalled()
})
test('[spec: cardigann/actions] invalid and expired tickets send nothing', async () => {
  const c = { env } as C
  const grant = await open<Record<string, unknown>>(c, 'torrent', url.split('/dl/bt.')[1])
  url = `${origin}/dl/bt.invalid`
  expect((await submit()).status).toBe(401)
  url = `${origin}/dl/bt.${await seal(c, 'torrent', { ...grant, exp: Date.now() - 1 })}`
  expect((await submit()).status).toBe(410)
  expect(upstream).not.toHaveBeenCalled()
})
test('[spec: cardigann/actions] recheck generation, status, route and definition before consuming', async () => {
  for (const change of ["generation='new'", "revision='new'", "status='disabled'", 'deleted_at=1']) {
    db.exec(`SAVEPOINT changed; UPDATE indexers SET ${change}`)
    expect((await submit()).status).toBe(410)
    db.exec('ROLLBACK TO changed; RELEASE changed')
  }
  const path = tracker.download.before.path
  try {
    tracker.download.before.path = 'other'
    expect((await submit()).status).toBe(410)
  } finally {
    tracker.download.before.path = path
  }
  expect(upstream).not.toHaveBeenCalled()
})
test('[spec: cardigann/actions] concurrent confirmations share one atomic claim and post only the typed comment', async () => {
  expect((await Promise.all([submit(), submit()])).map((r) => r.status).sort()).toEqual([200, 410])
  expect(upstream).toHaveBeenCalledTimes(2)
  expect(upstream.mock.calls[0][0]).toBe('https://tracker.invalid/comment.php')
  expect(upstream.mock.calls[0][1].body).toBe('tid=7&text=hello%26world')
  expect(JSON.stringify(db.prepare('SELECT * FROM indexer_approvals').all())).not.toContain('hello')
})
test('[spec: cardigann/actions] a fresh download requires its own confirmation', async () => {
  expect((await submit()).status).toBe(200)
  const next = await issue()
  expect(next).not.toBe(url)
  url = next
  const page = await app.request(url, {}, env)
  expect(await page.text()).toContain('Confirm: post a comment')
  expect(upstream).toHaveBeenCalledTimes(2)
  expect((await submit()).status).toBe(200)
  expect(upstream).toHaveBeenCalledTimes(4)
})
test('[spec: cardigann/actions] upstream failure cannot reopen the grant', async () => {
  upstream.mockRejectedValueOnce(Error('offline'))
  expect((await submit()).status).toBe(502)
  expect((await submit()).status).toBe(410)
  expect(upstream).toHaveBeenCalledTimes(1)
})
test('[spec: cardigann/actions] thanks uses the configured origin once and never follows redirects', async () => {
  const rule = {
    ...tracker,
    action: 'thanks',
    download: {
      before: { path: 'ajax.php', method: 'get', inputs: { action: 'say_thanks', id: '{{ .DownloadUri.Query.id }}' } },
    },
  } as unknown as Rule
  const vars = { '.DownloadUri.Query.id': '7' }
  const jar = new Map([['sid', 'test']])
  await expect(performAction(rule, jar, vars)).rejects.toThrow()
  await expect(performAction(rule, jar, vars, { action: 'comment', comment: 'a' })).rejects.toThrow()
  upstream.mockResolvedValueOnce(new Response(null, { status: 307, headers: { Location: '/again' } }))
  await performAction(rule, jar, vars, { action: 'thanks' })
  rule.download!.before!.path = 'https://other.invalid/thanks'
  await expect(performAction(rule, jar, vars, { action: 'thanks' })).rejects.toThrow()
  expect(upstream).toHaveBeenCalledTimes(1)
  expect(upstream.mock.calls[0][0]).toBe('https://tracker.invalid/ajax.php?action=say_thanks&id=7')
})
test('[spec: cardigann/actions] login credentials exist only in the one approved POST', async () => {
  const rule = {
    ...tracker,
    action: 'login',
    download: {
      before: {
        path: 'login.php',
        method: 'post',
        inputs: { username: '{{ .Config.username }}', password: '{{ .Config.password }}' },
      },
    },
  } as unknown as Rule
  const jar = new Map([['sid', 'test']])
  const vars = {}
  await performAction(rule, jar, vars, { action: 'login', username: 'user', password: 'secret&=' })
  expect(upstream.mock.calls[0][0]).toBe('https://tracker.invalid/login.php')
  expect(upstream.mock.calls[0][1].body).toBe('username=user&password=secret%26%3D')
  expect(vars).toEqual({})
  expect([...jar]).toEqual([['sid', 'test']])
})

test.each<{
  action: string
  label: string
  path: string
  inputs: Record<string, string>
  body: string
  expected: string
}>([
  {
    action: 'thanks',
    label: 'Confirm: send thanks',
    path: 'thanks.php',
    inputs: { torrentid: '{{ .DownloadUri.Query.id }}' },
    body: 'action=thanks',
    expected: 'torrentid=7',
  },
  {
    action: 'login',
    label: 'Confirm: sign in again',
    path: 'login.php',
    inputs: { username: '{{ .Config.username }}', password: '{{ .Config.password }}' },
    body: 'action=login&username=tester&password=one-time',
    expected: 'username=tester&password=one-time',
  },
])(
  '[spec: cardigann/actions] confirm $action for this download only',
  async ({ action, label, path, inputs, body, expected }) => {
    const original = tracker.download.before
    try {
      tracker.action = action
      tracker.download.before = { path, method: 'post', inputs }
      url = await issue()
      const page = await app.request(url, {}, env)
      expect(await page.text()).toContain(label)
      expect(upstream).not.toHaveBeenCalled()
      expect((await submit(body)).status).toBe(200)
      expect(upstream.mock.calls[0][1].body).toBe(expected)
      expect(upstream.mock.calls[1][1].body).toBeUndefined()
      expect((await submit(body)).status).toBe(410)
      expect(upstream).toHaveBeenCalledTimes(2)
      for (const table of ['indexers', 'indexer_approvals'])
        expect(JSON.stringify(db.prepare(`SELECT * FROM ${table}`).all())).not.toMatch(/tester|one-time/)
    } finally {
      tracker.action = 'comment'
      tracker.download.before = original
    }
  },
)
