import { afterEach, expect, test, vi } from 'vitest'
import { confirmed } from './share-check'
import { parseChannel } from './telegram'

afterEach(() => vi.unstubAllGlobals())

function check(provider: string, passcode?: string) {
  return confirmed({
    id: provider + ':1example',
    url: 'https://example.org/s/1example',
    delivery: 'cloudshare',
    provider,
    passcode,
    title: 'A',
    category: [2000],
  })
}
test('[spec: telegram/verified] require the 115 receive code and reject blocked shares with stale files', async () => {
  const reply = (state: number) =>
    Response.json({ state: true, errno: 0, data: { shareinfo: { share_state: state }, list: [{ cid: 'abcd' }] } })
  const fetch = vi.fn().mockResolvedValueOnce(reply(2)).mockResolvedValueOnce(reply(1))
  vi.stubGlobal('fetch', fetch)
  expect(await check('115')).toBe(false)
  expect(fetch).not.toHaveBeenCalled()
  expect(await check('115', 'abcd')).toBe(false)
  expect(await check('115', 'abcd')).toBe(true)
})
test('[spec: telegram/verified] Baidu requires a successful code exchange and listing', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ errno: -9 }))
    .mockResolvedValueOnce(Response.json({ errno: 0, randsk: 'abc' }))
    .mockResolvedValueOnce(Response.json({ errno: 0, list: [{ fs_id: 42 }] }))
  vi.stubGlobal('fetch', fetch)
  expect(await check('baidu', 'nope')).toBe(false)
  expect(await check('baidu', 'good')).toBe(true)
  expect(fetch.mock.calls[2][1].headers.cookie).toBe('BDCLND=abc')
})
test('[spec: telegram/verified] normalize 123 share links and require a nonexpired file listing', async () => {
  const [item] = parseChannel(
    '<div class="tgme_widget_message_text">Example<br><a href="https://www.123912.com/s/aaa-bbb?提取码:xy12">share</a></div>',
  )
  expect(item).toMatchObject({ provider: '123pan', passcode: 'xy12', url: 'https://www.123865.com/s/aaa-bbb' })
  if (item.delivery !== 'cloudshare') throw Error('missing share')
  const reply = (Expired: boolean) => Response.json({ code: 0, data: { Expired, InfoList: [{ FileId: 1 }] } })
  const fetch = vi.fn().mockResolvedValueOnce(reply(true)).mockResolvedValueOnce(reply(false))
  vi.stubGlobal('fetch', fetch)
  expect(await confirmed(item)).toBe(false)
  expect(await confirmed(item)).toBe(true)
  expect(new URL(fetch.mock.calls[0][0]).searchParams.get('SharePwd')).toBe('xy12')
})
test('[spec: telegram/verified] a token or cached list cannot override Quark expiry', async () => {
  const reply = (expired_at: number) => Response.json({ status: 200, code: 0, data: { expired_at, stoken: 'token' } })
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(reply(Date.now() - 100))
    .mockResolvedValueOnce(reply(Date.now() + 10000))
    .mockResolvedValueOnce(Response.json({ status: 200, code: 0, data: { is_expire: true, list: [{ fid: 'abc' }] } }))
  vi.stubGlobal('fetch', fetch)
  expect(await check('quark')).toBe(false)
  expect(await check('quark')).toBe(false)
  expect(fetch).toHaveBeenCalledTimes(3)
})

test('[spec: telegram/drives] UC requires a listing after the passcode exchange', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  for (const [list, expected] of [
    [[], false],
    [[{ fid: 'item' }], true],
  ] as const) {
    fetch
      .mockResolvedValueOnce(Response.json({ status: 200, code: 0, data: { stoken: 'ticket' } }))
      .mockResolvedValueOnce(Response.json({ status: 200, code: 0, data: { list, share: { status: 1 } } }))
    expect(await check('uc', 'aa12')).toBe(expected)
  }
  expect(fetch.mock.calls[0][0]).toContain('https://pc-api.uc.cn/')
  expect(JSON.parse(fetch.mock.calls[0][1].body).passcode).toBe('aa12')
})
test('[spec: telegram/drives] Guangya requires the right live share and a readable file', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const send = (data: object) => fetch.mockResolvedValueOnce(Response.json({ msg: 'success', data }))
  const info = { shareId: '1example', shareStatus: 1, leftTime: -1, needCode: true }
  send(info)
  expect(await check('guangya')).toBe(false)
  send({ ...info, shareStatus: 2 })
  expect(await check('guangya', 'abcd')).toBe(false)
  for (const auditStatus of [3, 4]) {
    send(info)
    send({ accessToken: 'guest' })
    send({ list: [{ fileId: 'x', auditStatus }] })
    expect(await check('guangya', 'abcd')).toBe(auditStatus === 4)
  }
  expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({ shareId: '1example', code: 'abcd' })
})
test('[spec: telegram/drives] Xunlei stops at a challenge and ignores expired entries', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ captcha_token: 'pending', url: 'https://example.org/challenge' }))
  vi.stubGlobal('fetch', fetch)
  expect(await check('xunlei')).toBe(false)
  expect(fetch).toHaveBeenCalledOnce()
  for (const share_status of ['EXPIRED', 'OK']) {
    fetch
      .mockResolvedValueOnce(Response.json({ captcha_token: 'ticket' }))
      .mockResolvedValueOnce(Response.json({ share_status, files: [{ id: 'item' }] }))
    expect(await check('xunlei', 'ab12')).toBe(share_status === 'OK')
  }
  expect(new URL(fetch.mock.calls[2][0]).searchParams.get('pass_code')).toBe('ab12')
})
test('[spec: telegram/drives] PikPak accepts only the public root listing for the same share', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { Location: 'https://example.org/s/1example/folder' } }),
    )
  vi.stubGlobal('fetch', fetch)
  expect(await check('pikpak')).toBe(false)
  expect(fetch).toHaveBeenCalledOnce()
  for (const [path, status, files, ok] of [
    ['/s/other', 'OK', [9], false],
    ['/s/1example', 'EXPIRED', [9], false],
    ['/s/1example', 'OK', [], false],
    ['/s/1example/folder', 'OK', [9], true],
  ] as const) {
    const table = [
      { path: 1, data: 2 },
      path,
      ['ShallowReactive', 3],
      { query: 4 },
      { share_status: 5, files: 6, file_num: 7, expiration_left_seconds: 8 },
      status,
      files,
      1,
      -1,
      { id: 10, kind: 11 },
      'abc',
      'drive#folder',
    ]
    fetch.mockResolvedValueOnce(
      new Response('<script type="application/json" id="__NUXT_DATA__">' + JSON.stringify(table) + '</script>'),
    )
    expect(await check('pikpak')).toBe(ok)
  }
})
