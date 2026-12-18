import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { searchQuery } from '@/shared/api'
import { SearchPage } from '.'

afterEach(() => vi.unstubAllGlobals())

test('[spec: telegram/videos] show the provider, passcode and separate share and magnet actions', async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  const platform = 'telegram:movies'
  cache.setQueryData(['sources'], {
    sources: [{ id: 'one', name: 'Telegram @movies', platform, search: true, exit: 'direct', qualities: [] }],
  })
  const title = '测试电影'
  const post = { platform, source: 'one', title, category: [2000], artists: [], qualities: [] }
  const share = 'https://pan.quark.cn/s/abc'
  const magnet = `magnet:?xt=urn:btih:${'1'.repeat(40)}`
  vi.stubGlobal('fetch', async () =>
    Response.json({
      failed: [],
      tunnelFailures: [],
      items: [
        { ...post, id: 'quark:abc', url: share, delivery: 'cloudshare', provider: 'quark', passcode: '12ab' },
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
  expect(html).toContain('Quark')
  expect(html).toContain('Passcode 12ab')
  expect(html).toContain('Open share')
  expect(html).toContain(`href="${share}"`)
  expect(html).toContain(`href="${magnet}"`)
  cache.clear()
})
