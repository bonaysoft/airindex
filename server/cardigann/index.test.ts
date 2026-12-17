import { afterEach, expect, test, vi } from 'vitest'
import catalog from '../../artifacts/cardigann.json'
import lock from '../../trackers.lock.json'
import rules from '../../artifacts/rules.json'
import { deliver, searchSite } from './index'
import { validateTorrent } from './torrent'

afterEach(() => {
  vi.restoreAllMocks()
})

test('[spec: public-trackers/add] count executable public versions without publishing their instructions', () => {
  const available = catalog.sites.flat().filter((v) => v.reason === 'supported')
  expect(
    available.every((v) =>
      'auth' in v ? v.access !== 'public' : v.access === 'public' || ('route' in v && v.route === 'local'),
    ),
  ).toBe(true)
  expect(available.filter((v) => v.access === 'public')).toHaveLength(lock.publicVersions)
  expect(available.map((v) => ['bt', v.source.split('/')[0], v.version, v.id].join(':')).sort()).toEqual(
    Object.keys(rules).sort(),
  )
  for (const source of catalog.releases)
    expect(source.supported).toBe(available.filter((v) => v.source === source.source).length)
  expect(JSON.stringify(catalog)).not.toMatch(/"(?:inputs|settings|selector|headers|vars|cookies)":|\{\{/)
})

test('[spec: public-trackers/results] pinned v11 and v12 interpret different detail pages', async () => {
  const uri = 'magnet:?xt=urn:btih:' + 'a'.repeat(40)
  const fetcher = vi.spyOn(globalThis, 'fetch')
  for (const [version, body] of [
    [11, '<a href="' + uri + '">link</a>'],
    [12, '<button id="magnet-button" data-link="' + btoa(uri) + '"></button>'],
  ] as const) {
    fetcher.mockResolvedValueOnce(new Response(body))
    const response = await deliver('bt:Prowlarr:' + version + ':blueroms', '/details/1')
    expect(response.headers.get('location')).toBe(uri)
  }
})
test('[spec: public-trackers/results] expand fixed category paths and encode form inputs exactly once', async () => {
  const upstream = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ results: [] }))
    .mockResolvedValueOnce(new Response('<html></html>'))
  await searchSite('bt:Jackett:0:therarbg', 'Big Buck Bunny', [2000])
  expect(upstream.mock.calls[0][0]).toContain(':category:Movies:keywords:Big%20Buck%20Bunny')
  await searchSite('bt:Jackett:0:bigfangroup', 'Я&x=1')
  expect(upstream.mock.calls[1][0]).toContain('search=%df%26%78%3d%31')
})
test('[spec: public-trackers/boundary] refuse foreign targets, private hosts, embedded credentials and invalid magnets', async () => {
  const upstream = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('Unexpected request'))
  for (const url of [
    '//localhost/',
    'https://user:pass@archive.org/',
    'https://archive.org:8443/',
    'https://[::1]/',
    'https://10.0.0.1/',
    'https://archive.org.example.com/',
    'http://archive.org/',
    'magnet:?xt=urn:btih:bad',
  ]) {
    await expect(deliver('bt:Prowlarr:11:internetarchive', url)).rejects.toThrow()
  }
  expect(upstream).not.toHaveBeenCalled()
})
test('[spec: public-trackers/boundary] reject truncated, oversized and structurally invalid metainfo', () => {
  for (const body of [
    'd4:infodee',
    'd4:info99999999999999:bad',
    'd4:infod4:name1:xee',
    'l'.repeat(40),
    'd4:infod6:lengthi1e4:name1:x12:piece lengthi1e6:pieces0:ee',
  ])
    expect(() => validateTorrent(new TextEncoder().encode(body))).toThrow()
})

test('[spec: cardigann/auth] HDSky posts directly to the download path after validating the session', async () => {
  const torrent = 'd4:infod6:lengthi1e4:name1:x12:piece lengthi1e6:pieces20:12345678901234567890ee'
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('<a href="logout.php">Logout</a>'))
    .mockResolvedValueOnce(new Response(torrent))
  const url = 'https://hdsky.me/download.php?id=32'
  expect(await (await deliver('bt:Jackett:0:hdsky', url, 'sid=synthetic')).text()).toBe(torrent)
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(fetcher).toHaveBeenLastCalledWith(url, expect.objectContaining({ method: 'POST' }))
})

test('[spec: cardigann/templates] balanced release groups and first-party session fallback', async () => {
  const { site } = await import('./index')
  const { extract } = await import('./fields')
  const field = site('bt:Jackett:0:hawke-uno').search.fields.title
  expect(extract(field, () => 'Film (Cut (HD) - Group)', {})).toBe('Film Cut (HD)-Group')
  expect(extract(field, () => 'Film (Cut - HONE)', {})).toBe('Film (Cut - HONE)')
  const rule = site('bt:Jackett:0:unionfansub')
  expect(rule.fields).toEqual(['cookie'])
  expect(rule.login?.method).toBe('cookie')
  expect(rule.login?.test?.path).toBe('/')
})

test('[spec: cardigann/magnets] private XML results never forward display names, keys or trackers', async () => {
  const platform = 'bt:Jackett:0:torrentclaw'
  const uri = 'magnet:?xt=urn:btih:' + 'a'.repeat(40)
  const account = JSON.stringify({ apikey: 'synthetic-key' })
  const caps = '<rss><channel/></rss>'
  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response(caps))
    .mockResolvedValueOnce(
      new Response(
        '<rss><channel><item><title>Ubuntu</title><enclosure url="' +
          uri +
          '&amp;dn=synthetic-key&amp;tr=https://tracker.invalid"/></item></channel></rss>',
      ),
    )
    .mockResolvedValueOnce(new Response(caps))
  const [hit] = await searchSite(platform, 'Ubuntu', [], false, account)
  expect(hit.privateMagnet).toBe(uri)
  expect(hit.magnet).toBeUndefined()
  expect(hit.id).not.toContain('magnet')
  expect((await deliver(platform, hit.privateMagnet!, account)).headers.get('location')).toBe(uri)
})

test('[spec: cardigann/magnets] visitor sessions use supplied cookies and never submit visitor forms', async () => {
  const hash = 'a'.repeat(40)
  const body =
    '<table id="listTable"><tbody><tr class="alt"><td><a href="sort-1">OS</a><a href="show-' +
    hash +
    '.html">Ubuntu</a></td></tr></tbody></table>'
  const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(body))
  for (const id of ['comicat', 'miobt']) {
    const platform = 'bt:Jackett:0:' + id
    const [hit] = await searchSite(platform, 'Ubuntu', [], true, 'sid=session-cookie')
    expect(hit?.privateMagnet, id).toBe('magnet:?xt=urn:btih:' + hash)
  }
  for (const [url, init] of fetcher.mock.calls) {
    expect(String(url)).toContain('search.php')
    expect(init?.method).toBe('GET')
    expect(new Headers(init?.headers).get('cookie')).toBe('sid=session-cookie')
  }
})
test('[spec: cardigann/magnets] extract a hash after a same-site detail request', async () => {
  const hash = 'b'.repeat(40)
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('<a href="logout.php?hash4u=ok">Out</a>'))
    .mockResolvedValueOnce(new Response('<ul><li>' + hash + '</li></ul>'))
  const response = await deliver('bt:Jackett:0:kinozal-magnet', '/download.php?id=42', 'sid=synthetic')
  expect(fetcher.mock.calls[1][0]).toBe('https://kinozal.me/get_srv_details.php?action=2&id=42')
  expect(response.headers.get('location')).toBe('magnet:?xt=urn:btih:' + hash)
})

const pirateBay = ['bt:Jackett:0:thepiratebay', 'bt:Prowlarr:11:thepiratebay']
test.each(pirateBay)('[spec: cardigann/keywords] %s keeps keyword letters and normalizes separators', async (id) => {
  const upstream = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => Response.json([{ id: '123', name: 'Ubuntu Linux', info_hash: 'a'.repeat(40) }]))
  for (const [query, expected] of [
    ['Linux', 'linux'],
    ['Ubuntu', 'ubuntu'],
    ['Ubuntu - Linux 24.04', 'ubuntu.linux.24.04'],
  ]) {
    const hits = await searchSite(id, query)
    expect(new URL(String(upstream.mock.lastCall![0])).searchParams.get('q')).toBe(expected)
    expect(hits[0]?.magnet).toBe('magnet:?xt=urn:btih:' + 'a'.repeat(40))
  }
})
test.each(pirateBay)('[spec: cardigann/empty] %s ignores the zero ID placeholder', async (id) => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    Response.json([{ id: '0', name: 'No results returned', info_hash: '0'.repeat(40) }]),
  )
  expect(await searchSite(id, 'no match')).toEqual([])
})
