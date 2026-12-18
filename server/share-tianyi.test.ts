import { afterEach, expect, test, vi } from 'vitest'
import { tianyiListing } from './share-tianyi'

afterEach(() => vi.unstubAllGlobals())

const signal = new AbortController().signal
const shared = {
  res_code: 0,
  expireTime: 0,
  shareId: 111,
  fileId: '523811212422043118',
  isFolder: true,
  shareMode: 1,
  reviewStatus: 1,
  needAccessCode: 0,
}

function responses(...values: unknown[]) {
  const fetch = vi.fn()
  for (const value of values) fetch.mockResolvedValueOnce(Response.json(value))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

test('[spec: telegram/drives] Tianyi verifies the copied access code and reads the exact shared folder', async () => {
  const fetch = responses(
    { ...shared, needAccessCode: 1, accessCode: 'abc1' },
    { res_code: 0, expireTime: 0, fileListAO: { count: 1, folderList: [{ id: '456' }] } },
  )
  expect(await tianyiListing('example', 'abc1', signal)).toBe(true)
  const [info, list] = fetch.mock.calls.map(([url]) => new URL(url))
  expect(info.origin).toBe('https://cloud.189.cn')
  expect(info.searchParams.get('shareCode')).toBe('example（访问码：abc1）')
  expect(list.pathname).toBe('/api/open/share/listShareDir.action')
  expect(Object.fromEntries(list.searchParams)).toMatchObject({
    shareId: '111',
    fileId: shared.fileId,
    accessCode: 'abc1',
  })
  for (const [, init] of fetch.mock.calls)
    expect(init).toMatchObject({ credentials: 'omit', redirect: 'manual', signal })
})

test('[spec: telegram/drives] Tianyi rejects missing and invalid codes, expired or unaudited metadata', async () => {
  for (const change of [
    { needAccessCode: 1, accessCode: '' },
    { res_code: 'ErrorAccessCode' },
    { reviewStatus: 0 },
    { expireTime: Date.now() - 1 },
    { shareId: undefined },
    { res_code: 'ShareAuditNotPass' },
  ]) {
    const fetch = responses({ ...shared, ...change })
    expect(await tianyiListing('example', '', signal)).toBe(false)
    expect(fetch).toHaveBeenCalledOnce()
  }
})

test('[spec: telegram/drives] Tianyi requires a nonempty, current listing with a real file id', async () => {
  const listing = { res_code: 0, expireTime: 0, fileListAO: { count: 1, fileList: [{ id: '123' }] } }
  responses(shared, listing)
  expect(await tianyiListing('example', '', signal)).toBe(true)
  for (const change of [
    { fileListAO: { count: 1, fileList: [] } },
    { fileListAO: { count: 1, fileList: [{ id: '0' }] } },
    { res_code: 'FileNotFound' },
    { expireTime: Date.now() - 1 },
    { success: false },
  ]) {
    responses(shared, { ...listing, ...change })
    expect(await tianyiListing('example', '', signal)).toBe(false)
  }
})
