import { afterEach, expect, test, vi } from 'vitest'
import type { C } from './auth'
import { withExit } from './network'
import { confirmed } from './share-check'

afterEach(() => vi.unstubAllGlobals())

const share = {
  id: 'xunlei:abc123',
  provider: 'xunlei',
  title: 'Test',
  url: 'https://pan.xunlei.com/s/abc123',
  delivery: 'cloudshare' as const,
  category: [2000],
}
test('[spec: telegram/xunlei] stop at an interactive challenge, an error or an empty grant', async () => {
  for (const json of [
    { url: 'https://example.com/', captcha_token: 'challenge' },
    { error: 'captcha_invalid', captcha_token: 'old' },
    { captcha_token: '' },
    {},
  ]) {
    const send = vi.fn().mockResolvedValueOnce(Response.json(json))
    vi.stubGlobal('fetch', send)
    expect(await confirmed(share)).toBe(false)
    expect(send).toHaveBeenCalledTimes(1)
  }
})
test('[spec: telegram/xunlei] send both guest requests through the assigned exit without a browser', async () => {
  const direct = vi.fn()
  vi.stubGlobal('fetch', direct)
  const send = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ captcha_token: 'valid' }))
    .mockResolvedValueOnce(
      Response.json({ share_status: 'OK', files: [{ id: '1', kind: 'drive#folder', name: 'Folder' }], file_num: 1 }),
    )
  const c = { env: { EXIT_HOME: { fetch: send } } } as unknown as C
  expect(await withExit(c, 'home', () => confirmed(share))).toMatchObject({ shareKind: 'folder', shareName: 'Folder' })
  expect(send).toHaveBeenCalledTimes(2)
  expect(direct).not.toHaveBeenCalled()
})

test('[spec: telegram/xunlei] reject redirects and HTTP failures even with a readable payload', async () => {
  const send = vi.fn()
  vi.stubGlobal('fetch', send)
  send.mockResolvedValueOnce(Response.json({ captcha_token: 'old' }, { status: 403 }))
  expect(await confirmed(share)).toBe(false)
  expect(send).toHaveBeenCalledTimes(1)
  send
    .mockResolvedValueOnce(Response.json({ captcha_token: 'new' }))
    .mockResolvedValueOnce(
      Response.json(
        { share_status: 'OK', files: [{ id: '1' }] },
        { status: 302, headers: { location: 'https://example.org' } },
      ),
    )
  expect(await confirmed(share)).toBe(false)
  expect(send).toHaveBeenCalledTimes(3)
  const [[, first], [, init], [, listing]] = send.mock.calls
  expect(init.headers['x-device-id']).not.toBe(first.headers['x-device-id'])
  expect(listing.headers['x-device-id']).toBe(init.headers['x-device-id'])
  expect(listing.headers['x-client-id']).toBe(init.headers['x-client-id'])
  expect(init).toMatchObject({ redirect: 'manual', credentials: 'omit' })
  expect(listing).toMatchObject({ redirect: 'manual', credentials: 'omit' })
})
