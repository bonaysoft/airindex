import { afterEach, expect, test, vi } from 'vitest'
import catalog from '../../artifacts/cardigann.json'
import rules from '../../artifacts/rules.json'
import { deliver, searchSite } from './index'
import { validateTorrent } from './torrent'

afterEach(() => {
  vi.restoreAllMocks()
})

test('[spec: public-trackers/add] count executable public versions without publishing their instructions', () => {
  const available = catalog.sites.flat().filter((v) => v.reason === 'supported')
  expect(available.every((v) => ('auth' in v ? v.access === 'private' : v.access === 'public'))).toBe(true)
  expect(available.filter((v) => !('auth' in v))).toHaveLength(136)
  expect(available.map((v) => ['bt', v.source.split('/')[0], v.version, v.id].join(':')).sort()).toEqual(
    Object.keys(rules).sort(),
  )
  for (const source of catalog.releases)
    expect(source.supported).toBe(available.filter((v) => v.source === source.source).length)
  expect(JSON.stringify(catalog)).not.toContain('"fields"')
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
