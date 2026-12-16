import { afterEach, expect, test, vi } from 'vitest'
import type { C } from '../server/auth'
import { authenticate } from '../server/cardigann/session'
import { TrackerLoginError } from '../server/cardigann/transport'
import { upstreamDeliver, upstreamSearch } from '../server/cardigann/upstream'
import { withExit } from '../server/network'
import { upstreamRules } from './upstream.mjs'

const base = 'https://proxy.example.org/1/api'
const jackett = 'http://jackett:9117/api/v2.0/indexers/example/results/torznab/api'
const config = (url = base, route?: string) =>
  upstreamRules(JSON.stringify([{ id: 'native', url, route }]))['bt:Torznab:0:native']
const rule = config()
const apikey = 'instance-key'
const account = JSON.stringify({ apikey })
const caps =
  '<caps><searching><search available="yes"/><tv-search available="yes"/></searching><categories><category id="5000"><subcat id="5040"/></category></categories></caps>'
const feed = (items: string) =>
  `<rss xmlns:torznab="http://torznab.com/schemas/2015/feed"><channel>${items}</channel></rss>`
const torrent = 'd4:infod6:lengthi1e4:name1:x12:piece lengthi1e6:pieces20:12345678901234567890ee'
const magnet = 'magnet:?xt=urn:btih:' + 'a'.repeat(40)
afterEach(() => {
  vi.restoreAllMocks()
})

test('[spec: cardigann/upstream] build accepts only explicit single-indexer origins and no credentials', () => {
  expect(upstreamRules(undefined)).toEqual({})
  expect(config(jackett, 'local')).toMatchObject({ id: 'upstream-native', route: 'local', fields: ['apikey'] })
  expect(config('http://prowlarr:9696/4/api', 'local').base).toContain('9696')
  expect(rule.login.test).toBeUndefined()
  for (const url of [
    jackett,
    base + '?apikey=secret',
    base + '#secret',
    'https://user@proxy.example.org/1/api',
    'https://localhost/1/api',
    'https://192.168.0.1/1/api',
    'https://host.test/api/v2.0/indexers/all/results/torznab/api',
    'https://host.test/api',
  ]) {
    expect(() => config(url)).toThrow('Invalid TRACKER_UPSTREAMS')
  }
  for (const host of [
    'localhost',
    '127.0.0.1',
    '[::1]',
    '169.254.169.254',
    'metadata.google.internal',
    'host.example.org',
  ])
    expect(() => config(`http://${host}/1/api`, 'local')).toThrow()
  const entry = { id: 'native', url: base }
  for (const rows of [[entry, entry], [{ ...entry, id: 'x:y' }], [{ ...entry, apikey }]])
    expect(() => upstreamRules(JSON.stringify(rows))).toThrow('Invalid TRACKER_UPSTREAMS')
})

test('[spec: cardigann/upstream] caps and search share a jar and expose only opaque ids and safe metadata', async () => {
  const input = await authenticate(rule, { apikey })
  const item =
    '<item><title>Show</title><torznab:attr name="category" value="5040"/><torznab:attr name="seeders" value="5"/><torznab:attr name="peers" value="8"/><torznab:attr name="downloadvolumefactor" value="0"/><enclosure length="99" url="/1/download?apikey=foreign&amp;link=private"/></item>'
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response(caps, { headers: { 'Set-Cookie': 'sid=private-cookie' } }))
    .mockResolvedValueOnce(
      new Response(
        feed(
          item +
            item.replace('5040', '2040').replace('private', 'other') +
            [
              apikey,
              'private-cookie',
              'https://proxy.example.org/path',
              'magnet:?xt=secret',
              '%69nstance-key',
              'https%3A%2F%2Fother.test',
              'private',
            ]
              .map((v) => item.replace('Show', v))
              .join(''),
        ),
      ),
    )
    .mockResolvedValueOnce(new Response(torrent))
  const hits = await upstreamSearch(rule, input, 'Show&apikey=bad', [5000], false, {
    '.Query.Type': 'tvsearch',
    '.Query.Season': '1',
    '.Query.Ep': '3',
    '.Config.apikey': 'bad',
  })
  expect(hits).toHaveLength(1)
  const { download, ...metadata } = hits[0]
  expect(metadata).toMatchObject({
    title: 'Show',
    category: [5040],
    seeders: 5,
    leechers: 3,
    size: 99,
    downloadVolumeFactor: 0,
  })
  expect(JSON.stringify(metadata)).not.toMatch(/proxy|private|instance-key|foreign/)
  expect(download).toBe('https://proxy.example.org/1/download?link=private')
  expect(new URL(String(fetcher.mock.calls[0][0])).searchParams.get('t')).toBe('caps')
  expect(Object.fromEntries(new URL(String(fetcher.mock.calls[1][0])).searchParams)).toEqual({
    t: 'tvsearch',
    q: 'Show&apikey=bad',
    season: '1',
    ep: '3',
    cat: '5000',
    apikey,
  })
  expect(new Headers(fetcher.mock.calls[1][1]?.headers).get('Cookie')).toBe('sid=private-cookie')
  expect(await (await upstreamDeliver(rule, input, download!)).text()).toBe(torrent)
  expect(fetcher.mock.calls[2][0]).toBe(download + '&apikey=' + apikey)
})

test('[spec: cardigann/upstream] local probes and downloads require the named exit and exact Jackett indexer', async () => {
  const local = config(jackett, 'local')
  const direct = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('Unexpected direct request'))
  const tunnel = vi
    .fn()
    .mockResolvedValueOnce(new Response(caps))
    .mockResolvedValueOnce(
      new Response(
        feed('<item><title>Example</title><link>/dl/example/?jackett_apikey=old&amp;path=opaque</link></item>'),
      ),
    )
    .mockResolvedValueOnce(new Response(torrent))
  const c = { env: { TRACKER_ROUTES: { 'upstream-native': ['home'] }, EXIT_HOME: { fetch: tunnel } } } as unknown as C
  const probe = () => upstreamSearch(local, account, 'Example', [], true, {})
  await expect(probe()).rejects.toThrow()
  expect(tunnel).not.toHaveBeenCalled()
  const [hit] = await withExit(c, 'home', probe)
  await withExit(c, 'home', () => upstreamDeliver(local, account, hit.download!))
  expect(tunnel.mock.calls[2][0]).toBe('http://jackett:9117/dl/example/?path=opaque&jackett_apikey=instance-key')
  expect(direct).not.toHaveBeenCalled()
})

test('[spec: cardigann/upstream] strip private magnet parameters and reject foreign links and unrelated categories', async () => {
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response(caps))
    .mockResolvedValueOnce(
      new Response(
        feed(`<item><title>External</title><link>https://other.test/1/download</link></item>
      <item><title>Valid</title><link>${magnet}&amp;dn=instance-key&amp;tr=private</link></item>`),
      ),
    )
    .mockResolvedValueOnce(new Response(caps))
  const hits = await upstreamSearch(rule, account, 'Valid', [], false, {})
  expect(hits).toHaveLength(1)
  expect(hits[0].privateMagnet).toBe(magnet)
  expect(hits[0].magnet).toBeUndefined()
  expect((await upstreamDeliver(rule, account, magnet + '&dn=private')).headers.get('location')).toBe(magnet)
  expect(await upstreamSearch(rule, account, 'Film', [2000], false, {})).toEqual([])
  expect(fetcher).toHaveBeenCalledTimes(3)
})

test('[spec: cardigann/upstream] invalid accounts, malformed responses, redirects and invalid downloads fail closed', async () => {
  const fetcher = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('Unexpected request'))
  for (const input of [undefined, '{}', JSON.stringify({ apikey, url: base })])
    await expect(upstreamSearch(rule, input, 'test', [], true, {})).rejects.toBeInstanceOf(TrackerLoginError)
  for (const url of ['https://evil.test/1/download', '/2/download', '/admin', '//user@proxy.example.org/1/download'])
    await expect(upstreamDeliver(rule, account, url)).rejects.toThrow()
  expect(fetcher).not.toHaveBeenCalled()
  for (const body of [
    '<html/>',
    '<error code="100" description="instance-key"/>',
    '<rss><channel>',
    '<!DOCTYPE rss><rss/>',
  ]) {
    fetcher.mockResolvedValueOnce(new Response(caps)).mockResolvedValueOnce(new Response(body))
    await expect(upstreamSearch(rule, account, 'test', [], true, {})).rejects.toThrow(/^(?!.*instance-key)/)
  }
  fetcher
    .mockClear()
    .mockResolvedValueOnce(Response.redirect('https://other.test/'))
    .mockResolvedValueOnce(new Response('<html/>'))
    .mockResolvedValueOnce(new Response(torrent.replace('12345678901234567890', 'instance-key12345678')))
  for (let i = 0; i < 3; i++) await expect(upstreamDeliver(rule, account, '/1/download')).rejects.toThrow()
  expect(fetcher).toHaveBeenCalledTimes(3)
})

test('[spec: cardigann/upstream] a reconnect needs a valid search result even when caps succeeds', async () => {
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('<error code="100" description="instance-key"/>'))
    .mockResolvedValueOnce(new Response(caps.replace('available="yes"', 'available="no"')))
    .mockResolvedValueOnce(new Response(caps))
    .mockResolvedValueOnce(new Response(feed('')))
    .mockResolvedValueOnce(new Response(caps))
    .mockResolvedValueOnce(
      new Response(feed(`<item><title>Probe</title><torznab:attr name="infohash" value="${'a'.repeat(40)}"/></item>`)),
    )
  const probe = () => upstreamSearch(rule, account, 'Probe', [], true, { '.Query.Type': 'delete' })
  await expect(probe()).rejects.toBeInstanceOf(TrackerLoginError)
  await expect(probe()).rejects.toThrow('Torznab search unavailable')
  expect(await probe()).toEqual([])
  expect(await probe()).toMatchObject([{ title: 'Probe', privateMagnet: magnet }])
  expect(fetcher.mock.calls.map(([input]) => new URL(String(input)).searchParams.get('t'))).toEqual([
    'caps',
    'caps',
    'caps',
    'search',
    'caps',
    'search',
  ])
})
