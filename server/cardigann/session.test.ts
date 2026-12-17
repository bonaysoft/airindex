import { afterEach, expect, test, vi } from 'vitest'
import { headerRule, loginRule } from './login'
import { compile, type Rule } from './rules'
import { authenticate, session } from './session'
import { request, TrackerLoginError } from './transport'

afterEach(() => {
  vi.restoreAllMocks()
})

const check = { path: 'index.php', selector: 'a[href="logout.php"]' }
const inputs = { uid: '{{ .Config.username }}', pwd: '{{ .Config.password }}' }
const form = { method: 'form', path: 'login.php', inputs, test: check }
const api = {
  method: 'get',
  path: 'api/torrents',
  inputs: { per_page: 1 },
  error: [{ selector: ':root:contains("Account is Banned")' }],
}
const bearer = { Authorization: ['Bearer {{ .Config.apikey }}'] }
const credentials = { username: 'reader', password: 'p&ss' }
function tracker(login: unknown, names = ['username', 'password'], headers?: Record<string, string[]>): Rule {
  const compiled = compile({
    id: 'sample',
    type: 'private',
    links: ['https://tracker.example/'],
    encoding: 'UTF-8',
    settings: names.map((name) => ({ name, type: 'text' })),
    login,
    caps: {},
    search: {
      paths: [{ path: 'browse', response: { type: 'json' } }],
      headers,
      rows: { selector: 'data' },
      fields: { title: { selector: 'title' }, download: { selector: 'download' } },
    },
  })
  if (!compiled) throw Error('Invalid test rule')
  return { ...compiled, categories: [] }
}

test('[spec: cardigann/auth] GET validates JSON using the selected API headers and rejects expired sessions', async () => {
  const rule = tracker(api, ['apikey', 'passkey'], bearer)
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ data: [] }))
  const account = await authenticate(rule, { apikey: 'token', passkey: 'download-key' })
  await expect(session(rule, undefined)).rejects.toThrow(TrackerLoginError)
  expect(fetcher).not.toHaveBeenCalled()
  const jar = await session(rule, account)
  expect(jar?.vars).toEqual({ '.Config.apikey': 'token', '.Config.passkey': 'download-key' })
  const [url, options] = fetcher.mock.calls[0]
  expect(url).toBe('https://tracker.example/api/torrents?per_page=1')
  expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer token')
  for (const body of [
    '<form>login</form>',
    '{"error":"denied"}',
    '{"message":"Account is Banned"}',
    '{"success":false}',
  ]) {
    fetcher.mockResolvedValueOnce(new Response(body))
    await expect(session(rule, account)).rejects.toThrow(TrackerLoginError)
  }
})

test('[spec: cardigann/auth] API keys remain on origin and network failures cannot echo query credentials', async () => {
  const rule = tracker({ ...api, inputs: { apikey: '{{ .Config.apikey }}' } }, ['apikey'])
  const account = await authenticate(rule, { apikey: 'hidden&value' })
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.redirect('https://foreign.example/', 307))
  await expect(session(rule, account)).rejects.toThrow('Tracker request rejected')
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(fetcher.mock.calls[0][0]).toBe('https://tracker.example/api/torrents?apikey=hidden%26value')
  fetcher.mockImplementationOnce(async (url) => {
    throw Error(String(url))
  })
  await expect(session(rule, account)).rejects.toThrow('Tracker request failed')
})

test('[spec: cardigann/auth] isolate login and download headers, retain API authorization on search', async () => {
  const rule = tracker({ ...api, headers: { 'X-Api-Key': ['{{ .Config.apikey }}'] } }, ['apikey'], bearer)
  rule.download = { headers: { Referer: ['{{ .Config.sitelink }}torrents.php'] } }
  const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ data: [] }))
  const jar = await session(rule, await authenticate(rule, { apikey: 'secret' }))
  await request(rule, 'browse', undefined, false, jar)
  await request(rule, 'file', undefined, true, jar)
  const [login, search, download] = fetcher.mock.calls.map(([, options]) => new Headers(options?.headers))
  expect(login.get('x-api-key')).toBe('secret')
  expect(login.has('Authorization')).toBe(false)
  expect(search.has('x-api-key')).toBe(false)
  expect(search.get('Authorization')).toBe('Bearer secret')
  expect(search.has('Referer')).toBe(false)
  expect(download.get('Referer')).toBe('https://tracker.example/torrents.php')
  expect(headerRule.safeParse({ Host: ['foreign.example'] }).success).toBe(false)
})

test('[spec: cardigann/auth] POST encodes custom inputs and discards the password and second factor', async () => {
  const rule = tracker(
    { ...form, method: 'post', inputs: { ...inputs, '2factor': '{{ .Config.2facode }}', remember: 1 } },
    ['username', 'password', '2facode'],
  )
  rule.encoding = 'windows-1251'
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('', { headers: { 'Set-Cookie': 'sid=valid' } }))
  const account = await authenticate(rule, { ...credentials, username: 'Я', '2facode': '123' })
  expect(fetcher.mock.calls[0][1]?.body).toBe('uid=%df&pwd=%70%26%73%73&2factor=%31%32%33&remember=%31')
  expect(account).toBe('sid=valid')
})

test('[spec: cardigann/auth] form resolves input names, hidden values and CSRF, and blocks foreign actions', async () => {
  const rule = tracker({
    ...form,
    selectors: true,
    inputs: { '#user': inputs.uid, '#pass': inputs.pwd },
    selectorinputs: { csrf: { selector: 'meta', attribute: 'content' } },
    cookies: ['JAVA=OK'],
  })
  const fetcher = vi.spyOn(globalThis, 'fetch')
  const page = (action: string) =>
    new Response(
      `<meta content="proof"><form action="${action}"><input type="hidden" name="nonce" value="one"><input id="user" name="u"><input id="pass" name="p"></form>`,
    )
  fetcher.mockResolvedValueOnce(page('//foreign.example/'))
  await expect(authenticate(rule, credentials)).rejects.toThrow(TrackerLoginError)
  expect(fetcher).toHaveBeenCalledTimes(1)
  fetcher
    .mockResolvedValueOnce(page('/submit'))
    .mockResolvedValueOnce(new Response('', { headers: { 'Set-Cookie': 'sid=valid' } }))
  expect(await authenticate(rule, credentials)).toBe('JAVA=OK; sid=valid')
  expect(fetcher.mock.calls[2][1]?.body).toBe('nonce=one&csrf=proof&u=reader&p=p%26ss')
})

test('[spec: cardigann/auth] CAPTCHA requires a manually supplied cookie and still checks expiry', async () => {
  const rule = tracker({ ...form, captcha: { type: 'image', selector: 'img', input: 'code' } })
  expect(rule.fields).toEqual(['cookie'])
  const fetcher = vi.spyOn(globalThis, 'fetch')
  await expect(authenticate(rule, credentials)).rejects.toThrow()
  expect(fetcher).not.toHaveBeenCalled()
  const account = await authenticate(rule, { cookie: 'sid=manual' })
  fetcher
    .mockResolvedValueOnce(new Response('<a href="logout.php">logout</a>'))
    .mockResolvedValueOnce(new Response('login'))
  expect((await session(rule, account))?.get('sid')).toBe('manual')
  await expect(session(rule, account)).rejects.toThrow(TrackerLoginError)
  expect(loginRule.safeParse({ ...form, inputs: { visitor_test: 'human' } }).success).toBe(false)
})

test('[spec: cardigann/auth] Torznab API checks reject XML errors and HTML sign-in pages', async () => {
  const rule = tracker({ method: 'get', path: 'api', inputs: { t: 'caps', apikey: '{{ .Config.apikey }}' } }, [
    'apikey',
  ])
  rule.search.paths[0].response = { type: 'xml' }
  const account = await authenticate(rule, { apikey: 'key' })
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('<caps><searching/></caps>'))
  expect((await session(rule, account))?.vars).toEqual({ '.Config.apikey': 'key' })
  for (const body of ['<error code="100"/>', '<html><form/></html>']) {
    fetcher.mockResolvedValueOnce(new Response(body))
    await expect(session(rule, account)).rejects.toThrow(TrackerLoginError)
  }
})

test('[spec: cardigann/auth] cookie sessions keep user-agent and CSRF settings separate from form credentials', async () => {
  const rule = tracker(
    { method: 'cookie', inputs: { cookie: '{{ .Config.cookie }}' }, test: check },
    ['cookie', 'useragent', 'csrf_token'],
    { 'User-Agent': ['{{ .Config.useragent }}'], 'x-csrf-token': ['{{ .Config.csrf_token }}'], Cookie: ['view=full'] },
  )
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('<a href="logout.php">logout</a>'))
  const account = await authenticate(rule, { cookie: 'sid=manual', useragent: 'Agent', csrf_token: 'csrf' })
  await session(rule, account)
  const headers = new Headers(fetcher.mock.calls[0][1]?.headers)
  expect(headers.get('cookie')).toBe('view=full; sid=manual')
  expect(headers.get('user-agent')).toBe('Agent')
  expect(headers.get('x-csrf-token')).toBe('csrf')
  await expect(
    authenticate(rule, { cookie: 'sid=manual', useragent: 'Agent\r\nInjected: no', csrf_token: 'csrf' }),
  ).rejects.toThrow()
  expect(fetcher).toHaveBeenCalledTimes(1)
})

test('[spec: cookiecloud/native-session] a synced cookie can obtain CSRF from the verified page', async () => {
  const rule = tracker(
    { method: 'cookie', inputs: { cookie: '{{ .Config.cookie }}' }, test: check },
    ['cookie', 'csrf_token'],
    { 'x-csrf-token': ['{{ .Config.csrf_token }}'] },
  )
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('<a href="logout.php">logout</a><meta name="csrf-token" content="from-page">'))
    .mockResolvedValueOnce(new Response('ok'))
  const jar = await session(rule, 'sid=synced')
  await request(rule, 'browse', undefined, false, jar)
  expect(new Headers(fetcher.mock.calls[1][1]?.headers).get('x-csrf-token')).toBe('from-page')
})
