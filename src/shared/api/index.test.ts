import { afterEach, expect, test, vi } from 'vitest'
import { createSync, issueKey, resolveTrack } from './index'

afterEach(() => {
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
      token: 'old',
      quality: i === 0 ? 'lossless' : 'hires',
    })
  }
})

test('[spec: music/selection] preserve refusal details and reject unrelated download targets', async () => {
  mock(
    Response.json({ detail: '仅提供试听' }, { status: 409 }),
    Response.json({ url: 'https://invalid.example.org/dl/test' }),
    Response.json({ url: '/admin/me' }),
  )
  const item = { url: '/dl/old' }
  await expect(resolveTrack(item, 'standard')).rejects.toMatchObject({ status: 409, message: '仅提供试听' })
  await expect(resolveTrack(item, 'exhigh')).rejects.toThrow('Could not read the server response')
  await expect(resolveTrack(item, 'lossless')).rejects.toThrow('Could not read the server response')
})

test('[spec: cookiecloud/privacy] read the one-time sync key from its creation response', async () => {
  const key = { id: 'key', password: 'secret', exit: 'home', endpoint: 'https://example.org/cookiecloud' }
  const network = mock(Response.json(key, { status: 201 }))
  expect(await createSync('home')).toEqual(key)
  expect(JSON.parse(String(network.mock.calls[0][1].body))).toEqual({ exit: 'home' })
})

test('[spec: telegram/clients] send only the selected delivery protocols', async () => {
  const network = mock(Response.json({ key: 'once' }))
  expect(await issueKey(['cloudshare'])).toEqual({ key: 'once' })
  expect(JSON.parse(String(network.mock.calls[0][1].body))).toEqual({ protocols: ['cloudshare'] })
})
