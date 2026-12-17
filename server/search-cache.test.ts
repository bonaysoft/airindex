import { expect, test, vi } from 'vitest'
import { searchCache } from './search-cache'

test('[spec: torznab/reuse] isolate accounts, coalesce, expire empty hits and recover after cooldown', async () => {
  vi.useFakeTimers()
  try {
    const search = searchCache<string[]>()
    const load = vi.fn(async () => [] as string[])
    await Promise.all([search('a', 'song', load), search('a', 'song', load)])
    await search('a', 'song', load)
    expect(load).toHaveBeenCalledTimes(1)
    await search('b', 'song', load)
    vi.advanceTimersByTime(16000)
    await search('a', 'song', load)
    expect(load).toHaveBeenCalledTimes(3)
    const fail = vi.fn(async () => {
      throw Error('offline')
    })
    for (const query of ['a', 'b', 'c']) await expect(search('a', query, fail)).rejects.toThrow('offline')
    expect(fail).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(31000)
    await expect(search('a', 'c', load)).resolves.toEqual([])
  } finally {
    vi.useRealTimers()
  }
})
