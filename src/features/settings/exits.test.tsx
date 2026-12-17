import { afterEach, expect, test, vi } from 'vitest'
import { checkExit, setSourceExit } from '@/shared/api'

afterEach(() => vi.unstubAllGlobals())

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
  await expect(checkExit('home')).rejects.toThrow('Could not read the server response')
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
