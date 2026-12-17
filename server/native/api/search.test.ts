import { readFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import { deliver, searchSite } from '../../cardigann'
import { adapters, nativeDirectory } from '..'

const prefix = 'bt:NabMux:1:'
afterEach(() => {
  vi.restoreAllMocks()
})
const title = 'Ubuntu 24'
const common = { name: title, id: 42, size: 120, seeders: 2 }
const link = '/download?id=42'
const table = (cells: string[], row = '') =>
  '<table><tr ' + row + '>' + cells.map((c) => '<td>' + c + '</td>').join('') + '</tr></table>'
const fixtures: [string, string, unknown, unknown?][] = [
  ['animebytes', '/scrape.php', { Groups: [{ FullName: title, Torrents: [{ Link: link, Seeders: 2 }] }] }],
  ['beyond-hd-api', '/api/torrents/', { results: [{ ...common, download_url: link, category: 'Movies' }] }],
  [
    'broadcasthenet',
    'api.broadcasthe.net',
    { result: { torrents: { 42: { ReleaseName: title, DownloadURL: link, Seeders: '2' } } } },
  ],
  ['filelist', '/api.php', [{ ...common, download_link: link, category: 'Movies HD' }]],
  ['hdbitsapi', '/api/torrents', { data: [{ ...common, filename: 'u.torrent', type_category: 1 }] }],
  ['mteamtp', '/api/torrent/search', { data: { data: [{ ...common, status: { seeders: '2' }, category: '419' }] } }],
  [
    'myanonamouse',
    '/tor/js/loadSearchJSONbasic.php',
    { data: [{ ...common, title, category: '13', size: '1.5 GiB' }] },
  ],
  ['nebulanceapi', '/api.php', { items: [{ rls_name: title, seed: 2, download: link }] }],
  ['passthepopcorn', '/torrents.php', { Movies: [{ Torrents: [{ Id: 42, ReleaseName: title, Seeders: '2' }] }] }],
  ['scenehd', '/browse.php', [{ ...common, category: '5' }]],
  ['torrentsyndikat', '/browse.php', { rows: [{ ...common, category: 9 }] }],
  [
    'pixelhd',
    '/torrents.php',
    table(
      [
        '<a href="torrents.php?id=1">Ubuntu 24</a>',
        '<a href="torrents.php?action=download&id=42">get</a>',
        '',
        '1 GB',
        '',
        '3',
        '2',
        '4',
      ],
      'class="group_torrent"',
    ),
  ],
  [
    'revopeers',
    '/browse.php',
    table([
      '<div class="br_right"><a><b>Ubuntu 24</b></a></div>',
      '',
      '',
      '<a href="download.php?id=42">get</a>',
      '',
      '',
      '1 GB',
      '3',
      '2',
      '1',
    ]).replace('<table>', '<table id="torrents-table">'),
  ],
  [
    'speedcd',
    '/browse/q/',
    '<div class="boxContent">' +
      table([
        '',
        '<div><a href="/t/42">Ubuntu 24</a></div>',
        '',
        '<a href="/download/42">get</a>',
        '',
        '1 GB',
        '1',
        '2',
        '3',
      ]) +
      '</div>',
  ],
  [
    'shazbat',
    '/search',
    '<div class="show" data-id="42"></div>',
    table(['', '', title, '1 GB', '<a href="load_torrent?id=42">get</a>'], 'class="eprow"'),
  ],
]
test.each(fixtures)(
  '[spec: native/search] %s normalizes results through the shared runtime',
  async (id, path, response, next) => {
    const platform = prefix + id
    const account = Object.fromEntries(
      adapters.get(platform)!.fields.map((k) => [k, k === 'cookie' ? 'sid=private-token' : 'private-value']),
    )
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const body = String(input).includes('/show?') ? next : response
      return typeof body === 'string' ? new Response(body) : Response.json(body)
    })
    const hits = await searchSite(platform, title, [], false, account)
    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatchObject({ title, details: undefined, download: expect.stringContaining('https://') })
    if (id !== 'shazbat') expect(hits[0].seeders).toBe(2)
    expect(hits[0].id).not.toContain('private')
    expect(String(fetcher.mock.calls[0][0])).toContain(path)
  },
)
test('[spec: native/isolation] refuse untrusted redirects, credentials, returned links and metainfo', async () => {
  const platform = prefix + 'filelist'
  const account = { username: 'operator', passkey: 'private-key' }
  const url = 'https://filelist.io/download'
  const foreign = 'https://filelist.io.example.org/'
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.redirect(foreign, 307))
    .mockResolvedValueOnce(Response.json([{ ...common, download_link: foreign }]))
    .mockResolvedValueOnce(new Response('<html>Login</html>'))
  await expect(searchSite(platform, title, [], true, { ...account, extra: 'pass' })).rejects.toThrow()
  await expect(searchSite(platform, title, [], true, account)).rejects.toThrow()
  expect(await searchSite(platform, title, [], true, account)).toEqual([])
  await expect(deliver(platform, foreign, account)).rejects.toThrow()
  await expect(deliver(platform, url, account)).rejects.toThrow()
  expect(fetcher).toHaveBeenCalledTimes(3)
  for (const [input] of fetcher.mock.calls) expect(new URL(String(input)).origin).toBe('https://filelist.io')
})
test('[spec: native/search] every site from the audited inventory appears once', () => {
  const audit = readFileSync('spec/delivery.md', 'utf8')
    .split('\n')
    .filter((line) => /^\| (Both applications|Jackett only|Prowlarr only) \|/.test(line))
    .flatMap((line) => line.split('|')[3].trim().split(', '))
  const names = (v: string[]) => v.map((n) => n.toLowerCase().replace(/[^a-z0-9]/g, '')).sort()
  expect(audit).toHaveLength(65)
  expect(names(nativeDirectory.map((d) => d.name!))).toEqual(names(audit))
})
test('[spec: native/isolation] withhold titles containing new session secrets', async () => {
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(
      Response.json({ token: 'issued-secret' }, { headers: { 'Set-Cookie': 'sid=rotated-cookie; Path=/' } }),
    )
    .mockResolvedValueOnce(
      Response.json(
        ['issued-secret', 'rotated-cookie', 'Ubuntu'].map((name, id) => ({
          name,
          id: id + 1,
          category: { id: 1 },
          url: '/details/' + id,
        })),
      ),
    )
  const hits = await searchSite(prefix + 'speedapp', 'Ubuntu', [], false, {
    email: 'example@example.org',
    password: 'example-password',
  })
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(hits.map((h) => h.title)).toEqual(['Ubuntu'])
})
test('[spec: native/search] retain all categories for a shared FileList label', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    Response.json([{ ...common, category: 'RO Dubbed', download_link: link }]),
  )
  const [hit] = await searchSite(prefix + 'filelist', 'Ubuntu', [2000], false, {
    username: 'operator',
    passkey: 'key-test',
  })
  expect(hit.category).toEqual([2000, 5000])
})
test('[spec: definitions/facts] every built-in site states its content and home page', () => {
  for (const site of nativeDirectory) {
    expect(site.categories.length, site.name).toBeGreaterThan(0)
    expect(new URL(site.home).protocol).toBe('https:')
  }
  expect(nativeDirectory.find((d) => d.name === 'SubsPlease')?.categories).toEqual(['Movies', 'TV'])
})
