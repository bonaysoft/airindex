import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { checkExit, exitsQuery, setSourceExit } from '../../shared/api'
import { Exits } from '.'

afterEach(() => vi.unstubAllGlobals())

test('[spec: music/egress] retain an unbound exit and warn without silently selecting direct', async () => {
  const network = vi.fn(async () =>
    Response.json({
      exits: ['direct', 'home'],
      sources: [{ id: 'qqmusic', name: 'QQ 音乐', exit: 'office' }],
    }),
  )
  vi.stubGlobal('fetch', network)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await client.fetchQuery(exitsQuery)
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <Exits />
    </QueryClientProvider>,
  )
  expect(html).toContain('office（不可用）')
  expect(html).toContain('不会自动直连')
  expect(html).toMatch(/<option[^>]*value="office"[^>]*selected/)
  expect(html).not.toMatch(/<option[^>]*value="direct"[^>]*selected/)
  expect(html).toContain('测试隧道 · home')
  expect(network).toHaveBeenCalledTimes(1)
  client.clear()
})

test('[spec: music/egress] check the selected exit without revealing addresses or changing any source', async () => {
  const network = vi.fn(async (_path: string, _init: RequestInit) =>
    Response.json({ region: 'CA', colo: 'YYZ', ip: '192.0.2.1' }),
  )
  vi.stubGlobal('fetch', network)
  await expect(checkExit('home')).resolves.toEqual({ region: 'CA', colo: 'YYZ' })
  expect(network).toHaveBeenCalledWith(
    '/admin/exits/check',
    expect.objectContaining({ method: 'POST', body: '{"exit":"home"}' }),
  )
  network.mockResolvedValueOnce(Response.json({ region: '192.0.2.1', colo: 'YYZ' }))
  await expect(checkExit('home')).rejects.toThrow('无法读取服务器响应')
})

test('[spec: music/egress] save one explicit selection and surface a rejected change', async () => {
  const network = vi.fn(async (_path: string, _init: RequestInit) => Response.json({ ok: true }))
  vi.stubGlobal('fetch', network)
  await expect(setSourceExit('qqmusic', 'direct')).resolves.toEqual({ ok: true })
  expect(network).toHaveBeenCalledWith(
    '/admin/exits/qqmusic',
    expect.objectContaining({ method: 'POST', body: '{"exit":"direct"}' }),
  )
  network.mockResolvedValueOnce(Response.json({ detail: '隧道未绑定。' }, { status: 400 }))
  await expect(setSourceExit('qqmusic', 'office')).rejects.toThrow('隧道未绑定。')
})
