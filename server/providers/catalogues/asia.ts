import { createHash } from 'node:crypto'
import { origins } from './hosts'
import { type Catalogue, clean, endpoint, field, json, page, rows, song } from './request'

export const asia: Catalogue[] = [
  {
    id: 'kugou',
    name: '酷狗音乐',
    ...origins.kugou,
    async search(q) {
      const data = await json(
        endpoint(this.host, '/song_search_v2', {
          keyword: q,
          format: 'json',
          platform: 'WebFilter',
          page: '1',
          pagesize: '30',
        }),
      )
      return rows(data, 'data.lists').map((t) => song(t.FileHash, t.SongName, t.SingerName, t.AlbumName, t.Duration))
    },
  },
  {
    id: 'migu',
    name: '咪咕音乐',
    ...origins.migu,
    async search(q) {
      const data = await json(
        endpoint(this.host, '/v1.0/content/search_all.do', {
          text: q,
          pageNo: '1',
          pageSize: '30',
          isCopyright: '1',
          sort: '1',
          searchSwitch: JSON.stringify({ song: 1, album: 0, singer: 0, tagSong: 1, mvSong: 0, bestShow: 1 }),
        }),
        { Referer: 'https://h5.nf.migu.cn/' },
      )
      return rows(data, 'songResultData.result').map((t) =>
        song(t.contentId, t.name ?? t.songName, t.singers, t.albumName),
      )
    },
  },
  {
    id: 'qianqian',
    name: '千千音乐',
    ...origins.qianqian,
    credentials: ['appid', 'secret'],
    async search(q, { appid, secret }) {
      const params = new URLSearchParams({
        appid,
        pageNo: '1',
        pageSize: '30',
        timestamp: String(Math.floor(Date.now() / 1000)),
        type: '1',
        word: q,
      })
      const sign = createHash('md5')
        .update(Array.from(params, ([k, v]) => `${k}=${v}`).join('&') + secret)
        .digest('hex')
      return rows(
        await json(endpoint(this.host, '/v1/search', { ...Object.fromEntries(params), sign })),
        'data.typeTrack',
      ).map((t) => song(t.TSID, t.title, t.artist, t.albumTitle, t.duration))
    },
  },
  {
    id: 'bilibili',
    name: '哔哩哔哩音频',
    ...origins.bilibili,
    async search(q) {
      const data = await json(
        endpoint(this.host, '/x/web-interface/search/type', { keyword: q, search_type: 'video', tids: '3' }),
      )
      return rows(data, 'data.result').map((t) =>
        song(
          t.bvid,
          t.title,
          t.author,
          undefined,
          clean(t.duration)
            .split(':')
            .reduce((a, b) => a * 60 + Number(b), 0),
        ),
      )
    },
  },
  {
    id: '5sing',
    name: '5sing',
    ...origins['5sing'],
    async search(q) {
      return rows(
        await json(endpoint(this.host, '/home/json', { keyword: q, sort: '1', page: '1', filter: '0', type: '0' })),
        'list',
      ).map((t) =>
        song(t.typeEname && t.songId ? `${clean(t.typeEname)}-${clean(t.songId)}` : null, t.songName, t.singer),
      )
    },
  },
  {
    id: 'streetvoice',
    name: '街声',
    ...origins.streetvoice,
    async search(q) {
      const html = await page(endpoint(this.host, '/search/', { q, type: 'song' }))
      if (!html.includes('list-group-song') && !html.includes('沒有找到')) throw new Error('Invalid song page')
      return Array.from(
        html.matchAll(
          /<h4[^>]*>\s*<a href="\/[^/"]+\/songs\/(\d+)\/">([\s\S]*?)<\/a>\s*<\/h4>\s*<h5[^>]*>([\s\S]*?)<\/h5>/g,
        ),
        (m) => song(m[1], m[2], m[3]),
      )
    },
  },
  {
    id: 'bodian',
    name: '波点音乐',
    ...origins.bodian,
    credentials: ['uid', 'token'],
    async search(q, { uid, token }) {
      return rows(
        await json(
          endpoint(this.host, '/api/search/music/list', { uid, token, keyword: q, pn: '0', rn: '30', correct: '1' }),
        ),
        'data.resultList',
      ).map((t) => song(t.musicId ?? t.rid ?? t.id, t.name ?? t.songName, t.artist, t.album, t.duration))
    },
  },
  {
    id: 'soda',
    name: '汽水音乐',
    ...origins.soda,
    credentials: ['cookie'],
    async search(q, { cookie }) {
      const data = await json(
        endpoint(this.host, '/luna/search/track', {
          keyword: q,
          aid: '386088',
          channel: 'pc_web',
          device_platform: 'web',
          cursor: '0',
          count: '30',
        }),
        { cookie },
      )
      return rows(data, 'result_groups.0.data').map((r) => {
        const t = field(r, 'entity.track')
        return song(
          field(t, 'id'),
          field(t, 'name'),
          field(t, 'artists'),
          field(t, 'album.name'),
          Number(field(t, 'duration')) / 1000,
        )
      })
    },
  },
  {
    id: 'moov',
    name: 'MOOV',
    ...origins.moov,
    async search(q) {
      const data = await json(
        endpoint(this.host, '/search/api/search/search', { value: q, type: 'product', from: '0', count: '30' }),
      )
      return rows(data, 'dataObject.primarySearch')
        .filter((t) => t.productType === 'AUDIO')
        .map((t) => song(t.productId, t.productTitle, t.artists ?? t.artist, t.albumTitle, t.productLength))
    },
  },
  {
    id: 'jiosaavn',
    name: 'JioSaavn',
    ...origins.jiosaavn,
    async search(q) {
      const data = await json(
        endpoint(this.host, '/api.php', {
          q,
          __call: 'search.getResults',
          _format: 'json',
          _marker: '0',
          api_version: '4',
          ctx: 'web6dot0',
          n: '30',
          p: '1',
        }),
      )
      return rows(data, 'results').map((t) =>
        song(
          t.id,
          t.title,
          field(t, 'more_info.artistMap.primary_artists') ?? t.subtitle,
          field(t, 'more_info.album'),
          field(t, 'more_info.duration'),
        ),
      )
    },
  },
  {
    id: 'joox',
    name: 'JOOX',
    ...origins.joox,
    async search(q) {
      const data = await json(
        endpoint(this.host, '/openjoox/v2/search_type', { key: q, country: 'hk', lang: 'zh_TW', type: '0' }),
      )
      return rows([field(data, 'tracks')].flat(2)).map((t) =>
        song(t.id, t.name, t.artist_list, t.album_name, t.play_duration),
      )
    },
  },
]
