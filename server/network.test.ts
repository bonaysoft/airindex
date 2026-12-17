import { expect, test, vi } from 'vitest'
import type { C } from './auth'
import { musicFetch, withSource } from './network'

test('[spec: music/egress] concurrent sources stay isolated, even across asynchronous callbacks', async () => {
  const home = vi.fn(async () => new Response('tunnel'))
  const direct = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('direct'))
  const c = {
    env: {
      EXIT_HOME: { fetch: home },
      DB: {
        prepare: () => ({
          bind: (id: string) => ({
            first: () =>
              id === 'qqmusic' ? { name: 'home', revision: 'one' } : { name: 'direct', revision: 'direct' },
          }),
        }),
      },
    },
  } as unknown as C
  try {
    const values = await Promise.all(
      ['qqmusic', 'netease', 'qqmusic'].map((id) =>
        withSource(c, id, async () => {
          await Promise.resolve()
          return (await musicFetch('https://u.y.qq.com/')).text()
        }),
      ),
    )
    expect(values).toEqual(['tunnel', 'direct', 'tunnel'])
    for (const url of [
      'http://u.y.qq.com',
      'https://u.y.qq.com.example.org',
      'https://127.0.0.1',
      'https://user@u.y.qq.com',
      'https://u.y.qq.com:8443',
    ]) {
      await expect(withSource(c, 'qqmusic', async () => musicFetch(url))).rejects.toMatchObject({ status: 403 })
    }
    expect(home).toHaveBeenCalledTimes(2)
    expect(direct).toHaveBeenCalledOnce()
  } finally {
    direct.mockRestore()
  }
})

function routed(tunnel: (url: string, init?: RequestInit) => Promise<Response>) {
  return {
    env: {
      EXIT_HOME: { fetch: vi.fn(tunnel) },
      DB: { prepare: () => ({ bind: () => ({ first: () => ({ name: 'home', revision: 'one' }) }) }) },
    },
  } as unknown as C & { env: { EXIT_HOME: { fetch: ReturnType<typeof vi.fn> } } }
}
const handshakeTimeout = () => Promise.reject(new Error('HandshakeTimeoutError: handshake timeout'))

test('[spec: music/egress] a connection that never completes its handshake is attempted once more through the same exit', async () => {
  const direct = vi.spyOn(globalThis, 'fetch')
  try {
    let calls = 0
    const once = routed(() => (calls++ ? Promise.resolve(new Response('ok')) : handshakeTimeout()))
    const body = new URLSearchParams({ a: '1' })
    const answer = await withSource(once, 'netease', () =>
      musicFetch('https://music.163.com/x', { method: 'POST', body }),
    )
    expect(await answer.text()).toBe('ok')
    expect(once.env.EXIT_HOME.fetch).toHaveBeenCalledTimes(2)

    const twice = routed(handshakeTimeout)
    await expect(withSource(twice, 'netease', () => musicFetch('https://music.163.com/x'))).rejects.toMatchObject({
      status: 502,
    })
    expect(twice.env.EXIT_HOME.fetch).toHaveBeenCalledTimes(2)

    for (const failure of [
      () => Promise.reject(new Error('Network connection lost.')),
      () => Promise.resolve(new Response('', { status: 503 })),
    ]) {
      const other = routed(failure)
      await expect(withSource(other, 'netease', () => musicFetch('https://music.163.com/x'))).rejects.toMatchObject({
        status: 502,
      })
      expect(other.env.EXIT_HOME.fetch).toHaveBeenCalledOnce()
    }
    expect(direct).not.toHaveBeenCalled()
  } finally {
    direct.mockRestore()
  }
})
