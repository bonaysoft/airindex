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
