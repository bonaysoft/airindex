import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { searchQuery } from '@/shared/api'
import { formatDateTime, setLocale } from '@/shared/i18n'
import { SearchPage } from '.'

afterEach(() => {
  vi.unstubAllGlobals()
  setLocale('en')
})

const share = 'https://pan.quark.cn/s/abc'
const magnet = `magnet:?xt=urn:btih:${'1'.repeat(40)}`
async function search(details: Record<string, unknown> = {}) {
  const cache = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  const platform = 'telegram:movies'
  cache.setQueryData(['sources'], {
    sources: [{ id: 'one', name: 'Telegram @movies', platform, search: true, exit: 'direct', qualities: [] }],
  })
  const title = '测试电影'
  const post = { platform, source: 'one', title, category: [2000], artists: [], qualities: [] }
  vi.stubGlobal('fetch', async () =>
    Response.json({
      failed: [],
      tunnelFailures: [],
      items: [
        {
          ...post,
          id: 'quark:abc',
          url: share,
          delivery: 'cloudshare',
          provider: 'quark',
          passcode: '12ab',
          ...details,
        },
        { ...post, id: 'magnet', url: magnet, delivery: 'magnet' },
      ],
    }),
  )
  await cache.fetchQuery(searchQuery(title))
  const html = renderToStaticMarkup(
    <QueryClientProvider client={cache}>
      <SearchPage q={title} initialSource="" initialQuality="standard" />
    </QueryClientProvider>,
  )
  cache.clear()
  return html
}

test('[spec: telegram/videos] show the provider, passcode and separate share and magnet actions', async () => {
  const html = await search()
  expect(html).toContain('Quark')
  expect(html).toContain('Passcode 12ab')
  expect(html).toContain('Open share')
  expect(html).toContain(`href="${share}"`)
  expect(html).toContain(`href="${magnet}"`)
  expect(html).not.toMatch(/Verified|Expires| MiB|NaN|Invalid Date/)
})

test('[spec: telegram/metadata] keep the Telegram title and show verified details in both languages', async () => {
  const details = {
    shareName: 'Movie (4K)',
    shareKind: 'folder',
    size: 1610612736,
    files: 3,
    verifiedAt: '2026-11-05T13:28:41.000Z',
    expiresAt: '2027-02-15T00:00:00.000Z',
  }
  const en = await search(details)
  expect(en).toContain('测试电影')
  expect(en).toContain(details.shareName)
  expect(en).toContain('Folder')
  expect(en).toContain('1.5 GiB')
  expect(en).toContain('3 files')
  expect(en).toContain('Passcode 12ab')
  expect(en).toContain(`Verified ${formatDateTime(details.verifiedAt)}`)
  expect(en).toContain(`Expires ${formatDateTime(details.expiresAt)}`)
  setLocale('zh')
  const zh = await search(details)
  expect(zh).toContain('文件夹')
  expect(zh).toContain('3 个文件')
  expect(zh).toContain(`验证于 ${formatDateTime(details.verifiedAt)}`)
  expect(zh).toContain(`到期于 ${formatDateTime(details.expiresAt)}`)
})

test('[spec: telegram/metadata] omit missing totals and duplicate names, preserve tiny file sizes', async () => {
  const html = await search({ shareName: '测试电影', shareKind: 'file', size: 512 })
  const result = new DOMParser().parseFromString(html, 'text/html').querySelector('li')?.textContent
  expect(result?.match(/测试电影/g)).toHaveLength(1)
  expect(result).toContain('512 B')
  expect(result).not.toMatch(/\d+ files?|Expires |Verified /)
})
