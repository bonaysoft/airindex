import { afterEach, expect, test, vi } from 'vitest'
import type { C } from '../auth'
import { tunnelExits, withExit } from '../network'
import { site } from './index'
import { request } from './transport'

afterEach(() => vi.restoreAllMocks())

const sites = [
  ['http', 'mixtapetorrent', 'http://www.mixtapetorrent.com/'],
  ['local', 'bitmagnet', 'http://bitmagnet:3333/'],
  ['local', 'magnetissimo', 'http://magnetissimo:4000/'],
  ['i2p', 'postman', 'http://tracker2.postman.i2p/'],
] as const
function fixture() {
  const direct = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('Unexpected direct request'))
  const home = vi.fn<typeof fetch>()
  const other = vi.fn<typeof fetch>()
  const c = {
    env: { EXIT_HOME: { fetch: home }, EXIT_OTHER: { fetch: other }, EXIT_INVALID: {} },
  } as unknown as C
  return { c, direct, home, other }
}

test.each(sites)(
  '[spec: cardigann/routes] %s %s uses only the authorized tunnel even without login',
  async (route, id, base) => {
    const rule = site(`bt:Jackett:0:${id}`)
    expect(rule).toMatchObject({ route, id, base })
    const { c, direct, home, other } = fixture()
    for (const exit of ['direct', 'invalid', 'missing'])
      await expect(withExit(c, exit, () => request(rule, 'search'))).rejects.toThrow()
    await expect(request(rule, 'search')).rejects.toThrow()
    for (const url of [
      '//other/',
      `//reader:pass@${new URL(base).host}`,
      base.replace('http:', 'https:'),
      `blob:${base}`,
      'http://bitmagnet:3000/',
    ])
      await expect(withExit(c, 'home', () => request(rule, url))).rejects.toThrow()
    expect(home).not.toHaveBeenCalled()
    home
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: '/next' } }))
      .mockResolvedValueOnce(new Response('ok'))
    await expect(withExit(c, 'home', () => request(rule, 'search'))).resolves.toMatchObject({ url: `${base}next` })
    expect(home.mock.calls.map(([url]) => url)).toEqual([`${base}search`, `${base}next`])
    expect(other).not.toHaveBeenCalled()
    expect(direct).not.toHaveBeenCalled()
  },
)

test('[spec: cardigann/routes] only usable tunnel bindings can authorize a session', async () => {
  const rule = site('bt:Jackett:0:3dtorrents')
  const { c, direct, home, other } = fixture()
  Object.assign(c.env, { EXIT_DIRECT: { fetch: home }, EXIT_bad: { fetch: home } })
  expect(tunnelExits(c)).toEqual(['home', 'other'])
  for (const exit of ['direct', 'invalid', 'missing']) {
    await expect(
      withExit(c, exit, () => request(rule, 'login', 'password=hidden', false, new Map())),
    ).rejects.toThrow()
  }
  expect(home).not.toHaveBeenCalled()
  expect(other).not.toHaveBeenCalled()
  expect(direct).not.toHaveBeenCalled()
})

test('[spec: cardigann/routes] session redirects and failures cannot send credentials to another origin or exit', async () => {
  const rule = site('bt:Jackett:0:3dtorrents')
  const { c, direct, home, other } = fixture()
  const send = (follow = true) =>
    withExit(c, 'home', () =>
      request(rule, 'login', 'password=hidden', false, new Map([['sid', 'secret']]), {}, true, follow),
    )
  home
    .mockResolvedValueOnce(Response.redirect('http://other/', 307))
    .mockResolvedValueOnce(Response.redirect(rule.base, 308))
    .mockRejectedValueOnce(Error('hidden'))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
  await expect(send()).rejects.toThrow('Tracker request rejected')
  await expect(send(false)).resolves.toMatchObject({ status: 308, bytes: new Uint8Array(), url: `${rule.base}login` })
  for (let i = 0; i < 2; i++) await expect(send()).rejects.toMatchObject({ cause: undefined, status: 502 })
  expect(home).toHaveBeenCalledTimes(4)
  for (const [url, init] of home.mock.calls) {
    expect(url).toBe(`${rule.base}login`)
    expect(init?.redirect).toBe('manual')
    expect(new Headers(init?.headers).get('Cookie')).toBe('sid=secret')
  }
  expect(other).not.toHaveBeenCalled()
  expect(direct).not.toHaveBeenCalled()
})

test('[spec: cardigann/routes] archive mirrors require an explicit public download adapter', async () => {
  const rule = site('bt:Jackett:0:internetarchive')
  const mirror = 'https://ia123.us.archive.org/3/items/foo/foo_archive.torrent'
  const direct = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (url) => (String(url) === mirror ? new Response('ok') : Response.redirect(mirror)))
  await expect(request({ ...rule, mirrors: undefined }, 'item', undefined, true)).rejects.toThrow()
  await expect(request(rule, 'item', undefined, true)).resolves.toMatchObject({
    url: mirror,
  })
  expect(direct).toHaveBeenCalledTimes(3)
})
