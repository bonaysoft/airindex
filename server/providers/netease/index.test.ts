import { afterEach, describe, expect, it, vi } from 'vitest'
import { cookieReader } from '../../cookies'
import { neteaseMusicPlatform } from '.'

afterEach(() => vi.unstubAllGlobals())

describe('Netease music platform', () => {
  it('[spec: cookiecloud/auto-enable] signs in with the music.163.com browser session', async () => {
    const read = cookieReader([
      { name: 'MUSIC_U', value: 'signed-in', domain: '.music.163.com' },
      { name: '__csrf', value: 'csrf', domain: '.music.163.com' },
      { name: 'NMTID', value: 'device', domain: '.163.com' },
      { name: 'other', value: 'mail', domain: '.mail.163.com' },
    ])
    const account = neteaseMusicPlatform.browser?.fromCookies(read)
    expect(account).toEqual(['MUSIC_U=signed-in', '__csrf=csrf', 'NMTID=device'])
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(Response.json({ code: 200, profile: { userId: 7, nickname: 'Listener' } }))
    vi.stubGlobal('fetch', fetch)
    await expect(neteaseMusicPlatform.open(account).account()).resolves.toMatchObject({ displayName: 'Listener' })
    expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).get('Cookie')).toContain('MUSIC_U=signed-in')
    expect(
      neteaseMusicPlatform.browser?.fromCookies(cookieReader([{ name: 'NMTID', value: 'x', domain: '.163.com' }])),
    ).toBeNull()
  })
})

describe('Netease music resource resolver', () => {
  it('uses the web playback format when the mobile request is rejected', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url === 'https://music.163.com/weapi/song/enhance/player/url/v1'
        ? Response.json({
            code: 200,
            data: [{ id: 123, code: 200, url: 'https://m701.music.126.net/full.mp3', type: 'mp3' }],
          })
        : Response.json({ code: -460, message: 'Network risk control.' }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const session = neteaseMusicPlatform.open(['MUSIC_U=session-value'])
    await expect(session.resolve({ trackId: '123', quality: 'standard' })).resolves.toMatchObject({
      url: 'https://m701.music.126.net/full.mp3',
    })
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('distinguishes a 404 without audio from lost sign-in and an expired membership', async () => {
    const expiry = Date.UTC(2025, 1, 1)
    const cases = [
      {
        account: { code: 200, profile: { userId: 1, nickname: 'Test' } },
        vip: { code: 200, data: { musicPackage: { expireTime: Date.UTC(2099, 1, 1) } } },
        status: 'unavailable',
        reason: 'provider_unavailable',
        membershipExpired: undefined,
      },
      {
        account: { code: 200, profile: { userId: 1, nickname: 'Test' } },
        vip: { code: 200, data: { musicPackage: { expireTime: expiry } } },
        status: 'unavailable',
        reason: 'membership_required',
        membershipExpired: true,
      },
      {
        account: { code: 200, profile: null },
        vip: { code: 200 },
        status: 'unknown',
        reason: 'authentication_required',
        membershipExpired: undefined,
      },
    ]
    for (const item of cases) {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          if (url.endsWith('/nuser/account/get')) return Response.json(item.account)
          if (url.endsWith('/client/vip/info')) return Response.json(item.vip)
          return Response.json({ code: 200, data: [{ id: 123, code: 404, url: null, st: -1 }] })
        }),
      )
      const session = neteaseMusicPlatform.open(['MUSIC_U=session-value'])
      await expect(session.resolve({ trackId: '123', quality: 'standard' })).rejects.toMatchObject({
        availability: {
          status: item.status,
          reason: item.reason,
          providerCode: '404',
          providerDetails: item.membershipExpired
            ? { membershipExpired: true }
            : expect.not.objectContaining({ membershipExpired: true }),
        },
      })
    }
  })

  it('leaves a failed playback request classified as network risk control', async () => {
    const fetchMock = vi.fn(async () => Response.json({ code: -460, message: 'Network risk control.' }))
    vi.stubGlobal('fetch', fetchMock)
    const session = neteaseMusicPlatform.open(['MUSIC_U=session-value'])
    await expect(session.resolve({ trackId: '123', quality: 'standard' })).rejects.toMatchObject({
      availability: { reason: 'risk_control', providerCode: '-460' },
    })
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it.each([301, 401, 503])('keeps account refusal %s distinct from membership expiry', async (code) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/nuser/account/get')
          ? Response.json({ code })
          : Response.json({ code: 200, data: [{ id: 123, code: 404, url: null }] }),
      ),
    )
    const session = neteaseMusicPlatform.open(['MUSIC_U=session-value'])
    await expect(session.resolve({ trackId: '123', quality: 'standard' })).rejects.toMatchObject({
      availability:
        code === 503
          ? { status: 'unavailable', reason: 'provider_unavailable' }
          : { reason: 'authentication_required' },
    })
  })

  it.each([
    ['m704', 'm701'],
    ['m804', 'm801'],
    ['m701', 'm701'],
  ])('[spec: music/egress] fetches a recording on %s from the overseas edge %s', async (node, edge) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          code: 200,
          data: [{ id: 123, code: 200, url: `http://${node}.music.126.net/a/b.flac`, type: 'flac' }],
        }),
      ),
    )
    const resource = await neteaseMusicPlatform.open(['MUSIC_U=v']).resolve({ trackId: '123', quality: 'lossless' })
    expect(resource.url).toBe(`https://${edge}.music.126.net/a/b.flac`)
  })

  it('resolves an entitled track through the authenticated WEAPI', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 200,
          data: [
            {
              id: 123,
              url: 'http://m701.music.126.net/audio.mp3',
              type: 'mp3',
              size: 4096,
              level: 'exhigh',
              code: 200,
              freeTrialInfo: null,
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      neteaseMusicPlatform.open(['MUSIC_U=session-value']).resolve({ trackId: '123', quality: 'exhigh' }),
    ).resolves.toEqual({
      url: 'https://m701.music.126.net/audio.mp3',
      headers: {
        Referer: 'https://music.163.com/',
        'User-Agent': 'Mozilla/5.0 MusicIndexer/1.0',
      },
      quality: 'exhigh',
      extension: 'mp3',
      contentType: 'audio/mpeg',
      contentLength: 4096,
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://music.163.com/weapi/song/enhance/player/url/v1',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Cookie: expect.stringContaining('MUSIC_U=session-value') }),
      }),
    )
  })

  it('uses the provider format for lossless resources instead of inferring it from requested quality', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 200,
            data: [
              {
                id: 123,
                url: 'https://m701.music.126.net/audio.flac',
                type: 'flac',
                size: 8192,
                level: 'lossless',
                code: 200,
                freeTrialInfo: null,
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    )

    await expect(
      neteaseMusicPlatform.open(['MUSIC_U=session-value']).resolve({ trackId: '123', quality: 'hires' }),
    ).resolves.toMatchObject({
      quality: 'lossless',
      extension: 'flac',
      contentType: 'audio/flac',
      contentLength: 8192,
    })
  })

  it('preserves a provider-declared container instead of relabeling it as MP3 or FLAC', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 200,
            data: [
              {
                id: 123,
                url: 'https://m701.music.126.net/audio.m4a',
                type: 'm4a',
                size: 4096,
                level: 'exhigh',
                code: 200,
                freeTrialInfo: null,
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    )

    await expect(
      neteaseMusicPlatform.open(['MUSIC_U=session-value']).resolve({ trackId: '123', quality: 'exhigh' }),
    ).resolves.toMatchObject({
      extension: 'm4a',
      contentType: 'audio/mp4',
    })
  })

  it('rejects preview-only tracks', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 200,
            data: [
              {
                id: 123,
                url: 'https://m701.music.126.net/preview.mp3',
                type: 'mp3',
                level: 'exhigh',
                code: 200,
                freeTrialInfo: { start: 0, end: 30 },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    )

    await expect(
      neteaseMusicPlatform.open(['MUSIC_U=session-value']).resolve({ trackId: '123', quality: 'exhigh' }),
    ).rejects.toThrow('Netease only returned a trial preview for this track.')
  })
})
