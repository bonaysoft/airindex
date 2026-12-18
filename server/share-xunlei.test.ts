import { type HTTPResponse, launch } from '@cloudflare/puppeteer'
import { expect, test, vi } from 'vitest'
import type { C } from './auth'
import { xunleiSessions } from './share-xunlei'

vi.mock('@cloudflare/puppeteer', () => ({ launch: vi.fn() }))

test('[spec: telegram/xunlei] isolate pages, match the listing and release the browser', async () => {
  const close = vi.fn(),
    release = vi.fn(),
    goto = vi.fn()
  const page = {
    setRequestInterception: vi.fn(),
    on: vi.fn(),
    goto,
    waitForResponse: async (match: (response: HTTPResponse) => boolean) => {
      const response = (host: string, id: string) =>
        ({
          url: () => 'https://' + host + '/drive/v1/share?share_id=' + id,
          request: () => ({ method: () => 'GET' }),
        }) as HTTPResponse
      expect(match(response('example.com', 'abc'))).toBe(false)
      expect(match(response('api-pan.xunlei.com', 'other'))).toBe(false)
      expect(match(response('api-pan.xunlei.com', 'abc'))).toBe(true)
      return { ok: () => true, json: async () => ({ share_id: 'abc' }) }
    },
  }
  const createBrowserContext = vi.fn(async () => ({ newPage: async () => page, close }))
  vi.mocked(launch).mockResolvedValue({ createBrowserContext, close: release } as unknown as Awaited<
    ReturnType<typeof launch>
  >)
  const sessions = xunleiSessions({ env: { BROWSER: {} } } as C)
  const signal = new AbortController().signal
  await expect(sessions.reader('missing')('abc', '', signal)).rejects.toThrow('Missing exit')
  const read = sessions.reader('direct')
  expect(await read('../abc', '', signal)).toBeNull()
  expect(launch).not.toHaveBeenCalled()
  expect(await read('abc', 'a&b', signal)).toEqual({ share_id: 'abc' })
  expect(goto.mock.calls[0][0]).toBe('https://pan.xunlei.com/s/abc?pwd=a%26b')
  goto.mockRejectedValueOnce(Error('timeout'))
  await expect(read('abc', '', signal)).rejects.toThrow('timeout')
  await sessions.close()
  expect(launch).toHaveBeenCalledTimes(1)
  expect(createBrowserContext).toHaveBeenCalledTimes(2)
  expect(close).toHaveBeenCalledTimes(2)
  expect(release).toHaveBeenCalledTimes(1)
})
