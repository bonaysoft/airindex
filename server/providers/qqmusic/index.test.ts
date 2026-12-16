import { afterEach, describe, expect, it, vi } from 'vitest'
import type { C } from '../../auth'
import { cookieReader } from '../../cookies'
import { withSource } from '../../network'
import { qqMusicPlatform } from '.'

const SONG_MID = '000vEqEm3Jy8Ot'
const MEDIA_MID = '003iXply4YrS4W'
const CDN = 'https://ws.stream.qqmusic.qq.com/'
const ACCOUNT = { musicId: '1234', musicKey: 'W_X_test', expiresAt: null }
const FILE = `M500${MEDIA_MID}.mp3`

const rpc = (data: unknown, code = 0) => Response.json({ code: 0, req: { code, data } })
const details = {
  track_info: { mid: SONG_MID, file: { media_mid: MEDIA_MID, size_128mp3: 100_000, size_320mp3: 0, size_flac: 0 } },
}
const cdn = { sip: ['http://aqqmusic.tc.qq.com/', CDN] }
const playback = {
  midurlinfo: [{ songmid: SONG_MID, result: 0, purl: `${FILE}?vkey=fake`, pneed: 0, pneedbuy: 0 }],
}

afterEach(() => vi.unstubAllGlobals())

describe('QQ Music', () => {
  it('[spec: cookiecloud/auto-enable] reads the y.qq.com session and the login type from browser cookies', async () => {
    const read = cookieReader([
      { name: 'uin', value: 'o0001234', domain: '.qq.com' },
      { name: 'qqmusic_key', value: 'Q_H_L_test', domain: '.qq.com' },
      { name: 'pgv_pvid', value: 'analytics', domain: '.qq.com' },
    ])
    const account = qqMusicPlatform.browser?.fromCookies(read)
    expect(account).toEqual({ musicId: '1234', musicKey: 'Q_H_L_test', expiresAt: null })
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(rpc({ info: { nick: 'Listener' } }))
    vi.stubGlobal('fetch', fetch)
    await expect(qqMusicPlatform.open(account).account()).resolves.toMatchObject({ externalAccountId: '1234' })
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toMatchObject({ comm: { tmeLoginType: '2' } })
    expect(
      qqMusicPlatform.browser?.fromCookies(cookieReader([{ name: 'uin', value: 'o0001234', domain: '.qq.com' }])),
    ).toBeNull()
  })

  it('reports an expired or rejected session without treating the account as anonymous', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(rpc({}, 1000))
    vi.stubGlobal('fetch', fetch)
    expect(await qqMusicPlatform.open({ ...ACCOUNT, expiresAt: 1 }).account()).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
    expect(await qqMusicPlatform.open(ACCOUNT).account()).toBeNull()
    await expect(qqMusicPlatform.open(null).resolve({ trackId: SONG_MID, quality: 'standard' })).rejects.toMatchObject({
      availability: { reason: 'authentication_required' },
    })
  })

  it('keeps the account usable when the avatar is outside the service CDN', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(rpc({ info: { nick: 'Listener', logo: 'https://pic6.y.qq.com.other.test/avatar' } })),
    )
    await expect(qqMusicPlatform.open(ACCOUNT).account()).resolves.toEqual({
      externalAccountId: ACCOUNT.musicId,
      displayName: 'Listener',
      avatarUrl: null,
    })
  })

  it('resolves the complete file for the confirmed MID and sends no session credentials to the CDN', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    fetch
      .mockResolvedValueOnce(rpc(details))
      .mockResolvedValueOnce(rpc(playback))
      .mockResolvedValueOnce(rpc(cdn))
      .mockResolvedValueOnce(
        new Response('x', {
          status: 206,
          headers: { 'Content-Range': 'bytes 0-0/100000', 'Content-Type': 'audio/mpeg' },
        }),
      )
    vi.stubGlobal('fetch', fetch)
    const session = qqMusicPlatform.open(ACCOUNT)

    await expect(session.resolve({ trackId: SONG_MID, quality: 'standard' })).resolves.toEqual({
      url: `${CDN}${FILE}?vkey=fake`,
      headers: {},
      quality: 'standard',
      extension: 'mp3',
      contentType: 'audio/mpeg',
      contentLength: 100_000,
    })
    const vkey = fetch.mock.calls[1]?.[1]
    const vkeyBody = JSON.parse(String(vkey?.body))
    expect(vkeyBody).toMatchObject({
      comm: { ct: 11, qq: ACCOUNT.musicId, authst: ACCOUNT.musicKey, tmeLoginType: 1 },
      req: { module: 'music.vkey.GetVkey', param: { songmid: [SONG_MID], filename: [FILE], uin: ACCOUNT.musicId } },
    })
    expect(vkeyBody.req.param).not.toHaveProperty('platform')
    expect(new Headers(vkey?.headers).get('cookie')).toContain(`uin=${ACCOUNT.musicId};`)
    expect(new Headers(fetch.mock.calls[2]?.[1]?.headers).get('cookie')).toBeNull()
    expect(new Headers(fetch.mock.calls[3]?.[1]?.headers).get('cookie')).toBeNull()
  })

  it('[spec: music/egress] uses the same tunnel for metadata, vkey, dispatch and the CDN probe', async () => {
    const tunnel = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(rpc(details))
      .mockResolvedValueOnce(rpc(playback))
      .mockResolvedValueOnce(rpc(cdn))
      .mockResolvedValueOnce(new Response('x', { status: 206, headers: { 'Content-Range': 'bytes 0-0/100000' } }))
    const direct = vi.fn()
    vi.stubGlobal('fetch', direct)
    const c = {
      env: {
        EXIT_HOME: { fetch: tunnel },
        DB: { prepare: () => ({ bind: () => ({ first: () => ({ name: 'home', revision: '1' }) }) }) },
      },
    } as unknown as C
    await expect(
      withSource(c, 'qqmusic', () => qqMusicPlatform.open(ACCOUNT).resolve({ trackId: SONG_MID, quality: 'standard' })),
    ).resolves.toMatchObject({ url: `${CDN}${FILE}?vkey=fake` })
    expect(tunnel.mock.calls.map(([url]) => url)).toEqual([
      ...Array(3).fill('https://u.y.qq.com/cgi-bin/musicu.fcg'),
      `${CDN}${FILE}?vkey=fake`,
    ])
    expect(direct).not.toHaveBeenCalled()
  })

  it('refuses a preview and a file with fewer bytes than the full song', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    fetch
      .mockResolvedValueOnce(rpc(details))
      .mockResolvedValueOnce(rpc({ ...playback, midurlinfo: [{ ...playback.midurlinfo[0], pneed: 1 }] }))
      .mockResolvedValueOnce(rpc(details))
      .mockResolvedValueOnce(rpc(playback))
      .mockResolvedValueOnce(rpc(cdn))
      .mockResolvedValueOnce(new Response('x', { status: 206, headers: { 'Content-Range': 'bytes 0-0/1000' } }))
    vi.stubGlobal('fetch', fetch)
    const session = qqMusicPlatform.open(ACCOUNT)
    const track = { trackId: SONG_MID, quality: 'standard' as const }
    await expect(session.resolve(track)).rejects.toMatchObject({ availability: { reason: 'trial_only' } })
    await expect(session.resolve(track)).rejects.toMatchObject({ availability: { reason: 'trial_only' } })
  })

  it('refuses a URL that points to a different file or a host outside the QQ Music CDN', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    fetch
      .mockResolvedValueOnce(rpc(details))
      .mockResolvedValueOnce(
        rpc({ ...playback, midurlinfo: [{ ...playback.midurlinfo[0], purl: 'other.mp3?vkey=fake' }] }),
      )
      .mockResolvedValueOnce(rpc(cdn))
      .mockResolvedValueOnce(rpc(details))
      .mockResolvedValueOnce(rpc(playback))
      .mockResolvedValueOnce(rpc({ sip: ['https://other.test/'] }))
      .mockResolvedValueOnce(rpc(details))
      .mockResolvedValueOnce(rpc(playback))
      .mockResolvedValueOnce(rpc({}))
    vi.stubGlobal('fetch', fetch)
    const session = qqMusicPlatform.open(ACCOUNT)
    const track = { trackId: SONG_MID, quality: 'standard' as const }
    for (const _ of [1, 2, 3]) {
      await expect(session.resolve(track)).rejects.toMatchObject({ availability: { reason: 'malformed_response' } })
    }
    expect(fetch).toHaveBeenCalledTimes(9)
  })

  it('refuses missing quality, wrong track facts and an empty authorized URL', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    fetch
      .mockResolvedValueOnce(rpc({ track_info: { ...details.track_info, mid: MEDIA_MID } }))
      .mockResolvedValueOnce(rpc(details))
      .mockResolvedValueOnce(rpc(details))
      .mockResolvedValueOnce(rpc({ ...playback, midurlinfo: [{ ...playback.midurlinfo[0], purl: '' }] }))
    vi.stubGlobal('fetch', fetch)
    const session = qqMusicPlatform.open(ACCOUNT)
    await expect(session.resolve({ trackId: SONG_MID, quality: 'standard' })).rejects.toMatchObject({
      availability: { reason: 'malformed_response' },
    })
    await expect(session.resolve({ trackId: SONG_MID, quality: 'hires' })).rejects.toMatchObject({
      availability: { reason: 'provider_unavailable' },
    })
    await expect(session.resolve({ trackId: SONG_MID, quality: 'standard' })).rejects.toMatchObject({
      availability: { reason: 'provider_unavailable' },
    })
  })
})

describe('QQ Music refusals', () => {
  it.each([
    ['a paid song', { pay_play: 1, pay_month: 1 }, 'membership_required', 'membership'],
    ['a free song', { pay_play: 0, pay_month: 0 }, 'region_restricted', 'region'],
  ])('records why QQ Music answers 104003 to the signed-in account for %s', async (_case, pay, reason, refusal) => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    fetch
      .mockResolvedValueOnce(rpc({ track_info: { ...details.track_info, pay } }))
      .mockResolvedValueOnce(
        rpc({ ...playback, uin: '', midurlinfo: [{ ...playback.midurlinfo[0], result: 104003, purl: '' }] }),
      )
    vi.stubGlobal('fetch', fetch)
    await expect(
      qqMusicPlatform.open(ACCOUNT).resolve({ trackId: SONG_MID, quality: 'standard' }),
    ).rejects.toMatchObject({
      availability: {
        status: 'unavailable',
        reason,
        providerCode: '104003',
        providerDetails: { paid: pay.pay_play === 1, accountRefusal: refusal },
      },
    })
  })

  it('asks for the account to sign in again when QQ Music rejects its session for playback', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(rpc(details)).mockResolvedValueOnce(rpc({}, 1000)),
    )
    await expect(
      qqMusicPlatform.open(ACCOUNT).resolve({ trackId: SONG_MID, quality: 'standard' }),
    ).rejects.toMatchObject({ availability: { reason: 'authentication_required', providerCode: '1000' } })
  })
})
