import { afterEach, expect, test, vi } from 'vitest'
import { pollAuth, resolveTrack } from './index'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function mock(...responses: Response[]) {
  const network = vi.fn(async (_path: string, _init: RequestInit) => {
    const response = responses.shift()
    if (!response) throw new Error('Unexpected request')
    return response
  })
  vi.stubGlobal('fetch', network)
  vi.stubGlobal('location', new URL('https://example.org'))
  return network
}

test('[spec: music/reconnect] retry the same QR session across two transient failures', async () => {
  vi.useFakeTimers()
  const network = mock(
    new Response(null, { status: 502 }),
    new Response(null, { status: 504 }),
    Response.json({ status: 'connected' }),
  )
  const signal = new AbortController().signal
  const pending = pollAuth('netease', 'latest', signal)
  await vi.runAllTimersAsync()
  expect(await pending).toEqual({ status: 'connected' })
  expect(network).toHaveBeenCalledTimes(3)
  for (const [path, init] of network.mock.calls) {
    expect(path).toBe('/admin/sources/netease/poll')
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{"state":"latest"}')
    expect(init.signal).toBe(signal)
  }
})

test('[spec: music/reconnect] stop polling after the third gateway error', async () => {
  vi.useFakeTimers()
  const network = mock(...Array.from({ length: 3 }, () => new Response(null, { status: 503 })))
  const failed = expect(pollAuth('netease', 's', new AbortController().signal)).rejects.toMatchObject({ status: 503 })
  await vi.runAllTimersAsync()
  await failed
  expect(network).toHaveBeenCalledTimes(3)
})

test('[spec: music/reconnect] stop on expiry and authentication errors', async () => {
  const network = mock(Response.json({ status: 'expired' }), new Response(null, { status: 401 }))
  const signal = new AbortController().signal
  expect(await pollAuth('netease', 'old', signal)).toEqual({ status: 'expired' })
  await expect(pollAuth('netease', 'new', signal)).rejects.toMatchObject({ status: 401 })
  expect(network).toHaveBeenCalledTimes(2)
})

test('[spec: music/reconnect] closing the dialog cancels scheduled retries', async () => {
  vi.useFakeTimers()
  const network = mock(new Response(null, { status: 502 }))
  const controller = new AbortController()
  const pending = pollAuth('netease', 'session', controller.signal)
  await vi.advanceTimersByTimeAsync(100)
  expect(vi.getTimerCount()).toBe(1)
  controller.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(vi.getTimerCount()).toBe(0)
  expect(network).toHaveBeenCalledTimes(1)
})

test('[spec: music/selection] request the chosen track and quality on every click', async () => {
  const network = mock(Response.json({ url: '/dl/fresh' }), Response.json({ url: 'https://example.org/dl/new' }))
  const item = { source: 'netease', id: '42', title: 'Song', durationMs: 142000, url: '/dl/old' }
  expect(await resolveTrack(item, 'lossless')).toEqual({ url: '/dl/fresh' })
  expect(await resolveTrack(item, 'hires')).toEqual({ url: 'https://example.org/dl/new' })
  expect(network).toHaveBeenCalledTimes(2)
  for (const [i, [path, init]] of network.mock.calls.entries()) {
    expect(path).toBe('/admin/tracks')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({
      source: 'netease',
      trackId: '42',
      title: 'Song',
      quality: i === 0 ? 'lossless' : 'hires',
      durationMs: 142000,
    })
  }
})

test('[spec: music/selection] preserve refusal details and reject unrelated download targets', async () => {
  mock(
    Response.json({ detail: '仅提供试听' }, { status: 409 }),
    Response.json({ url: 'https://invalid.example.org/dl/test' }),
    Response.json({ url: '/admin/me' }),
  )
  const item = { source: 'netease', id: '42', title: 'Song' }
  await expect(resolveTrack(item, 'standard')).rejects.toMatchObject({ status: 409, message: '仅提供试听' })
  await expect(resolveTrack(item, 'exhigh')).rejects.toThrow('无法读取服务器响应')
  await expect(resolveTrack(item, 'lossless')).rejects.toThrow('无法读取服务器响应')
})
