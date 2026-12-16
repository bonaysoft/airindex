import { afterEach, expect, it, vi } from 'vitest'
import type { C } from '../auth'
import { musicFetch, withExit } from '../network'
import { fivesingMusicPlatform, searchFivesing } from './fivesing'
import { decodeMiguAnswer, miguMusicPlatform, searchMigu } from './migu'
import { qianqianMusicPlatform, searchQianqian } from './qianqian'

afterEach(() => vi.unstubAllGlobals())

type Route = (url: URL, init?: RequestInit) => Response
function serve(routes: Record<string, Route>) {
  const fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    const route = routes[url.hostname + url.pathname]
    if (!route) throw new Error(`unexpected ${url.href}`)
    return route(url, init)
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}
function audio(length: number, type = 'audio/mpeg') {
  return new Response(new Uint8Array([0x49]), {
    status: 206,
    headers: { 'Content-Type': type, 'Content-Range': `bytes 0-0/${length}` },
  })
}
const KEY = new TextEncoder().encode('Jk8qzuePiJ1qE3mDYhLQ3T73DtDoAhLP')
function obfuscate(value: unknown, seed = 37) {
  const plain = new TextEncoder().encode(JSON.stringify(value))
  return new Uint8Array([1, 2, 3, seed, ...plain.map((b, i) => (b - seed + KEY[i % KEY.length]) & 0xff)])
}
const resolve = (platform: typeof miguMusicPlatform, trackId: string) =>
  platform.open(null).resolve({ trackId, quality: 'standard' })

it('[spec: music-1/mainland] Migu offers its 128 kbps recordings and delivers only a complete file', async () => {
  const song = (contentId: string, duration = 223) => ({
    code: '000000',
    data: {
      url: 'https://freetyst.nf.migu.cn/public/song.mp3?Key=k',
      audioFormatType: 'PQ',
      song: { contentId, duration },
    },
  })
  let answer: unknown = song('42')
  const fetch = serve({
    'c.musicapp.migu.cn/v1.0/content/search_all.do': () =>
      Response.json({
        songResultData: {
          result: [
            {
              contentId: '42',
              copyrightId: '7',
              name: ' 稻香 ',
              singers: [{ name: '周杰伦' }],
              albums: [{ name: '魔杰座' }],
              rateFormats: [{ formatType: 'PQ', resourceType: '2' }],
            },
            {
              contentId: '43',
              copyrightId: '8',
              name: 'Ringtone only',
              rateFormats: [{ formatType: 'LQ', resourceType: '3' }],
            },
          ],
        },
      }),
    'c.musicapp.migu.cn/strategy/listen-url/h5/v2.4': () => new Response(obfuscate(answer)),
    'freetyst.nf.migu.cn/public/song.mp3': () => audio(3_577_106),
  })
  expect(await searchMigu(null, ' 稻香 ')).toEqual([
    { id: '7-42', title: '稻香', artists: ['周杰伦'], album: '魔杰座' },
  ])
  expect(decodeMiguAnswer(new TextEncoder().encode('{"a":1}'))).toEqual(new TextEncoder().encode('{"a":1}'))
  await expect(resolve(miguMusicPlatform, '7-42')).resolves.toMatchObject({
    url: 'https://freetyst.nf.migu.cn/public/song.mp3?Key=k',
    extension: 'mp3',
    contentLength: 3_577_106,
  })
  const listen = new URL(String(fetch.mock.calls[1][0]))
  expect(Object.fromEntries(listen.searchParams)).toMatchObject({ contentId: '42', copyrightId: '7', toneFlag: 'PQ' })
  answer = song('42', 60)
  await expect(resolve(miguMusicPlatform, '7-42')).rejects.toMatchObject({ availability: { reason: 'trial_only' } })
  answer = song('99')
  await expect(resolve(miguMusicPlatform, '7-42')).rejects.toThrow('requested song')
  answer = { code: '200001', info: 'denied' }
  await expect(resolve(miguMusicPlatform, '7-42')).rejects.toThrow('complete song')
  await expect(resolve(miguMusicPlatform, '42')).rejects.toThrow('invalid')
  await expect(miguMusicPlatform.open(null).resolve({ trackId: '7-42', quality: 'lossless' })).rejects.toThrow(
    'quality',
  )
})

it('[spec: music-1/mainland] Qianqian offers only songs released in full and checks the file size', async () => {
  let link: Record<string, unknown> = {
    TSID: 'T42',
    path: 'https://audio04.dmhmusic.com/song.mp3?xcode=x',
    format: 'mp3',
    size: 11_984_884,
    rate: 320,
  }
  const fetch = serve({
    'music.91q.com/v1/search': () =>
      Response.json({
        data: {
          typeTrack: [
            {
              TSID: 'T42',
              title: '晴れの日',
              artist: [{ name: '告五人' }],
              albumTitle: 'Single',
              duration: 299,
              isVip: 0,
            },
            { TSID: 'T43', title: 'Member song', isVip: 1 },
          ],
        },
      }),
    'music.91q.com/v1/song/tracklink': () => Response.json({ data: link }),
    'audio04.dmhmusic.com/song.mp3': () => audio(11_984_884),
  })
  expect(await searchQianqian(null, '晴天')).toEqual([
    { id: 'T42', title: '晴れの日', artists: ['告五人'], album: 'Single', durationMs: 299_000 },
  ])
  const query = new URL(String(fetch.mock.calls[0][0])).searchParams
  expect(query.get('appid')).toBe('16073360')
  expect(query.get('sign')).toMatch(/^[0-9a-f]{32}$/)
  const full = (durationMs: number | null) =>
    qianqianMusicPlatform.open(null).resolve({ trackId: 'T42', quality: 'standard', durationMs })
  await expect(full(299_000)).resolves.toMatchObject({ contentLength: 11_984_884 })
  await expect(full(30_000)).rejects.toMatchObject({ availability: { reason: 'trial_only' } })
  await expect(full(null)).rejects.toMatchObject({ availability: { reason: 'trial_only' } })
  link = { ...link, size: 1 }
  await expect(resolve(qianqianMusicPlatform, 'T42')).rejects.toMatchObject({ availability: { reason: 'trial_only' } })
  link = { TSID: 'T42', trail_audio_info: { path: 'https://audio04.dmhmusic.com/trial.mp3' } }
  await expect(resolve(qianqianMusicPlatform, 'T42')).rejects.toMatchObject({ availability: { reason: 'trial_only' } })
})

it('[spec: music-1/mainland] 5sing delivers the best complete MP3 its singer uploaded', async () => {
  let data: Record<string, unknown> = {
    squrl: 'https://wsaudiobssdlbig.kugou.com/sq.mp3',
    sqsize: '10462607',
    sqext: 'mp3',
    lqurl: 'https://wsaudiobssdlbig.kugou.com/lq.mp3',
    lqsize: '4185069',
    lqext: 'mp3',
  }
  serve({
    'search.5sing.kugou.com/home/json': (url) => {
      expect(url.protocol).toBe('http:')
      return Response.json({
        list: [
          { songId: 15622111, songName: '<em class="keyword">晴天</em>', singer: 'Vk', typeEname: 'fc' },
          { songId: 1, songName: 'Unknown type', typeEname: 'mv' },
        ],
      })
    },
    '5sapi.kugou.com/song/getSongUrl': () => Response.json({ code: 1000, data }),
    'wsaudiobssdlbig.kugou.com/sq.mp3': () => audio(10_462_607),
    'wsaudiobssdlbig.kugou.com/lq.mp3': () => audio(4_185_069),
  })
  expect(await searchFivesing(null, '晴天')).toEqual([{ id: 'fc-15622111', title: '晴天', artists: ['Vk'] }])
  await expect(resolve(fivesingMusicPlatform, 'fc-15622111')).resolves.toMatchObject({
    url: 'https://wsaudiobssdlbig.kugou.com/sq.mp3',
    contentLength: 10_462_607,
  })
  data = { ...data, squrl: '', sqsize: '0' }
  await expect(resolve(fivesingMusicPlatform, 'fc-15622111')).resolves.toMatchObject({ contentLength: 4_185_069 })
  data = { ...data, lqsize: '1' }
  await expect(resolve(fivesingMusicPlatform, 'fc-15622111')).rejects.toMatchObject({
    availability: { reason: 'trial_only' },
  })
  await expect(resolve(fivesingMusicPlatform, 'mv-1')).rejects.toThrow('invalid')
})

it('[spec: music-1/mainland] a network exit allows plain HTTP only for the 5sing search host', async () => {
  const tunnel = vi.fn(async () => new Response('{}'))
  const c = { env: { EXIT_CN: { fetch: tunnel } } } as unknown as C
  await withExit(c, 'cn', async () => {
    await musicFetch('http://search.5sing.kugou.com/home/json')
    expect(() => musicFetch('http://5sapi.kugou.com/song/getSongUrl')).toThrow(expect.objectContaining({ status: 403 }))
    expect(() => musicFetch('http://music.91q.com/v1/search')).toThrow(expect.objectContaining({ status: 403 }))
  })
  expect(tunnel).toHaveBeenCalledTimes(1)
})
