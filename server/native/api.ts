import { load } from 'cheerio/slim'
import {
  FileList,
  HDBitsApi,
  MTeamTp,
  MyAnonamouse,
  RevoPeers,
  SceneHD,
  SpeedCD,
  TorrentSyndikat,
} from './api/categories'
import type { Adapter, Context, Hit, Options } from './types'

type Row = Record<string, unknown>
function row(value: unknown): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid tracker response')
  return Object.fromEntries(Object.entries(value).map(([key, v]) => [key.toLowerCase(), v]))
}
function list(value: unknown) {
  if (!Array.isArray(value)) throw Error('Expected tracker results')
  return value.map(row)
}
const str = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '')
const enc = (v: unknown) => encodeURIComponent(str(v))
const params = (v: Record<string, string>) => new URLSearchParams(v).toString()
const num = (v: unknown) => (str(v) ? Number(str(v).replaceAll(',', '')) : undefined)
function size(value: unknown) {
  const m = /([\d.,]+)\s*([kmgt])i?b/i.exec(str(value))
  return m
    ? Math.round(Number(m[1].replaceAll(',', '')) * 1024 ** ('kmgt'.indexOf(m[2].toLowerCase()) + 1))
    : num(value)
}
function hit(r: Row, download: unknown, category?: number[]): Hit {
  return {
    title: str(r.releasename ?? r.name ?? r.title),
    download: str(download),
    category,
    size: size(r.size),
    seeders: num(r.seeders),
    leechers: num(r.leechers),
    grabs: num(r.times_completed ?? r.snatched ?? r.grabs),
    published: str(r.added ?? r.utadded ?? r.created_at ?? r.upload_date ?? r.uploadtime ?? r.time ?? r.createddate),
    downloadVolumeFactor: [true, 1, '1', 'yes'].includes((r.freeleech ?? r.is_freeleech ?? r.free) as string)
      ? 0
      : undefined,
  }
}
async function json(ctx: Context, path: string, opts?: Options) {
  const { text } = await ctx.request(path, opts)
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw Error('Invalid tracker JSON')
  }
}
function post(data: unknown, headers: Record<string, string> = {}): Options {
  return { body: JSON.stringify(data), headers: { 'Content-Type': 'application/json', ...headers } }
}
function ptp(ctx: Context) {
  return { ApiUser: ctx.credentials.username, ApiKey: ctx.credentials.apikey }
}
const syndikat = '/api_9djWe8Tb2NE3p6opyqnh/v1/browse.php'
const mam = (ctx: Context) => ({ Cookie: 'mam_id=' + ctx.credentials.mam_id })
const key = (ctx: Context) => ({ 'x-api-key': ctx.credentials.apikey })
const xhr = { headers: { 'X-Requested-With': 'XMLHttpRequest' } }
const cookie = ['cookie']
const pair = ['username', 'passkey']
export const apiSites: Adapter[] = [
  {
    id: 'animebytes',
    name: 'AnimeBytes',
    access: 'private',
    base: 'https://animebytes.tv/',
    fields: pair,
    categories: [5070, 2000, 3000],
    async search(ctx) {
      const results: Hit[] = []
      for (const type of ['anime', 'music']) {
        if (ctx.cat.length && !ctx.cat.some((c) => (Math.floor(c / 1000) === 3) === (type === 'music'))) continue
        const data = row(
          await json(
            ctx,
            '/scrape.php?' +
              params({
                type,
                username: ctx.credentials.username,
                torrent_pass: ctx.credentials.passkey,
                searchstr: ctx.q,
                sort: 'grouptime',
                way: 'desc',
                limit: '50',
              }),
          ),
        )
        for (const group of list(data.groups ?? []))
          for (const r of list(group.torrents)) {
            const category = type === 'music' ? 3000 : /movie/i.test(str(group.groupname)) ? 2000 : 5070
            results.push({
              ...hit(r, r.link, [category]),
              title: [str(group.fullname), str(r.property)].filter(Boolean).join(' '),
              downloadVolumeFactor: num(r.rawdownmultiplier),
              uploadVolumeFactor: num(r.rawupmultiplier),
            })
          }
      }
      return results
    },
  },
  {
    id: 'beyond-hd-api',
    name: 'Beyond-HD',
    access: 'private',
    base: 'https://beyond-hd.me/',
    fields: ['apikey', 'rsskey'],
    categories: [2000, 5000],
    async search(ctx) {
      const data = row(
        await json(
          ctx,
          '/api/torrents/' + enc(ctx.credentials.apikey),
          post({ action: 'search', rsskey: ctx.credentials.rsskey, search: ctx.q }),
        ),
      )
      return list(data.results).map((r) => hit(r, r.download_url, [/tv/i.test(str(r.category)) ? 5000 : 2000]))
    },
  },
  {
    id: 'broadcasthenet',
    name: 'BroadcasTheNet',
    access: 'private',
    base: 'https://broadcasthe.net/',
    hosts: ['api.broadcasthe.net'],
    fields: ['apikey'],
    categories: [5000],
    async search(ctx) {
      const data = row(
        await json(
          ctx,
          'https://api.broadcasthe.net/',
          post(
            {
              jsonrpc: '2.0',
              id: crypto.randomUUID().slice(0, 8),
              method: 'getTorrents',
              params: [ctx.credentials.apikey, { search: ctx.q.replaceAll(' ', '%') }, 100, 0],
            },
            { 'Content-Type': 'application/json-rpc' },
          ),
        ),
      )
      const torrents = row(data.result).torrents
      return Object.values(row(torrents))
        .map(row)
        .map((r) => hit(r, r.downloadurl))
    },
  },
  {
    id: 'filelist',
    name: 'FileList',
    access: 'private',
    base: 'https://filelist.io/',
    fields: pair,
    categories: FileList.categories,
    async search(ctx) {
      const auth = Buffer.from(ctx.credentials.username + ':' + ctx.credentials.passkey).toString('base64')
      const data = await json(ctx, '/api.php?action=search-torrents&type=name&query=' + enc(ctx.q), {
        headers: { Authorization: 'Basic ' + auth },
      })
      return list(data).map((r) => ({
        ...hit(r, r.download_link, FileList.map(r.category)),
        uploadVolumeFactor: r.doubleup ? 2 : 1,
      }))
    },
  },
  {
    id: 'hdbitsapi',
    name: 'HDBits',
    access: 'private',
    base: 'https://hdbits.org/',
    fields: pair,
    categories: HDBitsApi.categories,
    async search(ctx) {
      const data = row(await json(ctx, '/api/torrents', post({ ...ctx.credentials, search: ctx.q, limit: 100 })))
      return list(data.data).map((r) =>
        hit(
          r,
          '/download.php/' + enc(r.filename) + '?id=' + enc(r.id) + '&passkey=' + enc(ctx.credentials.passkey),
          HDBitsApi.map(r.type_category),
        ),
      )
    },
  },
  {
    id: 'mteamtp',
    name: 'M-Team TP',
    access: 'private',
    base: 'https://api.m-team.cc/',
    hosts: ['kp.m-team.cc'],
    fields: ['apikey'],
    categories: MTeamTp.categories,
    async search(ctx) {
      const modes = ctx.cat.length
        ? [...new Set(ctx.cat.map((c) => (Math.floor(c / 1000) === 6 ? 'adult' : 'normal')))]
        : ['normal']
      const results: Hit[] = []
      for (const mode of modes) {
        const data = row(
          await json(
            ctx,
            '/api/torrent/search',
            post({ mode, keyword: ctx.q, pageNumber: 1, pageSize: 100, categories: [] }, key(ctx)),
          ),
        )
        for (const r of list(row(data.data).data)) {
          const status = row(r.status)
          results.push({
            ...hit({ ...r, ...status }, '/api/torrent/genDlToken?id=' + enc(r.id), MTeamTp.map(r.category)),
            downloadVolumeFactor: status.discount === 'FREE' ? 0 : undefined,
          })
        }
      }
      return results
    },
    async resolve(ctx, url) {
      const token = row(await json(ctx, url, { method: 'POST', headers: key(ctx) }))
      if (!str(token.data)) throw Error('Missing download URL')
      return str(token.data)
    },
  },
  {
    id: 'myanonamouse',
    name: 'MyAnonamouse',
    access: 'private',
    base: 'https://www.myanonamouse.net/',
    fields: ['mam_id'],
    categories: MyAnonamouse.categories,
    async search(ctx) {
      const query = params({
        'tor[text]': ctx.q,
        'tor[searchType]': 'all',
        'tor[srchIn][title]': 'true',
        'tor[srchIn][author]': 'true',
        'tor[srchIn][narrator]': 'true',
        'tor[searchIn]': 'torrents',
        'tor[sortType]': 'default',
        'tor[startNumber]': '0',
        'tor[cat][]': '0',
      })
      const data = row(await json(ctx, '/tor/js/loadSearchJSONbasic.php?' + query, { headers: mam(ctx) }))
      return list(data.data).map((r) => hit(r, '/tor/download.php?tid=' + enc(r.id), MyAnonamouse.map(r.category)))
    },
    async resolve(ctx, url) {
      return (await ctx.request(url, { download: true, headers: mam(ctx) })).bytes
    },
  },
  {
    id: 'nebulanceapi',
    name: 'Nebulance',
    access: 'private',
    base: 'https://nebulance.io/',
    fields: ['apikey'],
    categories: [5000],
    async search(ctx) {
      const data = row(
        await json(
          ctx,
          '/api.php?' +
            params({ action: 'search', api_key: ctx.credentials.apikey, age: '>0', per_page: '100', release: ctx.q }),
        ),
      )
      return list(data.items).map((r) =>
        hit(
          {
            name: r.rls_name || r.group_name,
            size: r.size,
            added: r.rls_utc,
            seeders: r.seed,
            leechers: r.leech,
            grabs: r.snatch,
          },
          r.download,
        ),
      )
    },
  },
  {
    id: 'passthepopcorn',
    name: 'PassThePopcorn',
    access: 'private',
    base: 'https://passthepopcorn.me/',
    fields: ['username', 'apikey'],
    categories: [2000],
    async search(ctx) {
      const data = row(
        await json(
          ctx,
          '/torrents.php?action=advanced&json=noredirect&grouping=0&order_by=time&order_way=desc&searchstr=' +
            enc(ctx.q),
          { headers: ptp(ctx) },
        ),
      )
      return list(data.movies).flatMap((movie) =>
        list(movie.torrents).map((r) => hit(r, '/torrents.php?action=download&id=' + enc(r.id))),
      )
    },
    async resolve(ctx, url) {
      return (await ctx.request(url, { download: true, headers: ptp(ctx) })).bytes
    },
  },
  {
    id: 'scenehd',
    name: 'SceneHD',
    access: 'private',
    base: 'https://scenehd.org/',
    fields: ['passkey'],
    categories: SceneHD.categories,
    async search(ctx) {
      const pass = '&passkey=' + enc(ctx.credentials.passkey)
      return list(await json(ctx, '/browse.php?api=' + pass + '&search=' + enc(ctx.q))).map((r) =>
        hit(r, '/download.php?id=' + enc(r.id) + pass, SceneHD.map(r.category)),
      )
    },
  },
  {
    id: 'torrentsyndikat',
    name: 'Torrent-Syndikat',
    access: 'private',
    base: 'https://torrent-syndikat.org/',
    fields: ['apikey'],
    categories: TorrentSyndikat.categories,
    async search(ctx) {
      const data = row(
        await json(
          ctx,
          syndikat + '?' + params({ apikey: ctx.credentials.apikey, limit: '50', ponly: 'false', searchstring: ctx.q }),
        ),
      )
      return list(data.rows).map((r) =>
        hit(
          r,
          '/download.php?id=' + enc(r.id) + '&apikey=' + enc(ctx.credentials.apikey),
          TorrentSyndikat.map(r.category),
        ),
      )
    },
  },
  {
    id: 'pixelhd',
    name: 'PiXELHD',
    access: 'private',
    base: 'https://pixelhd.me/',
    fields: cookie,
    categories: [2000],
    async search(ctx) {
      const $ = load((await ctx.request('/torrents.php?order_by=time&order_way=desc&groupname=' + enc(ctx.q))).text)
      return $('tr.group_torrent')
        .toArray()
        .map((el) => {
          const tr = $(el),
            cells = tr.children('td')
          const group = tr.closest('div.browsePoster').find('strong:has(a[title="View Torrent"])').first().text().trim()
          return hit(
            {
              name: [group, tr.find('a[href^="torrents.php?id="]').first().text()].join(' '),
              size: cells.eq(3).text(),
              grabs: cells.eq(5).text(),
              seeders: cells.eq(6).text(),
              leechers: cells.eq(7).text(),
            },
            tr.find('a[href^="torrents.php?action=download"]').attr('href'),
          )
        })
    },
  },
  {
    id: 'revopeers',
    name: 'RevoPeers',
    access: 'private',
    base: 'https://revopeers.me/',
    fields: cookie,
    categories: RevoPeers.categories,
    async search(ctx) {
      const $ = load((await ctx.request('/browse.php?titleonly=1&search=' + enc(ctx.q))).text)
      return $('#torrents-table tr:has(.br_right)')
        .toArray()
        .map((el) => {
          const tr = $(el),
            cells = tr.children('td')
          const cat = tr.find('.br_type a').attr('href')?.split('cat=')[1]
          return hit(
            {
              name: tr.find('.br_right > a b').text(),
              size: cells.eq(6).text(),
              grabs: cells.eq(7).text(),
              seeders: cells.eq(8).text(),
              leechers: cells.eq(9).text(),
            },
            cells.eq(3).find('a').attr('href'),
            RevoPeers.map(cat),
          )
        })
    },
  },
  {
    id: 'speedcd',
    name: 'Speed.cd',
    access: 'private',
    base: 'https://speed.cd/',
    fields: cookie,
    categories: SpeedCD.categories,
    async search(ctx) {
      const $ = load((await ctx.request('/browse/q/' + enc(ctx.q))).text)
      return $('div.boxContent > table tr:has(a[href^="/t/"])')
        .toArray()
        .map((el) => {
          const tr = $(el),
            cells = tr.children('td')
          const cat = cells.eq(0).find('a').attr('href')?.split('/').pop()
          return hit(
            {
              name: cells.eq(1).find('a[href^="/t/"]').text(),
              added: cells.eq(1).find('span[class^="elapsedDate"]').attr('title')?.replace(' at', ''),
              size: cells.eq(5).text(),
              grabs: cells.eq(6).text(),
              seeders: cells.eq(7).text(),
              leechers: cells.eq(8).text(),
            },
            cells.eq(3).find('a[href^="/download/"]').attr('href'),
            SpeedCD.map(cat),
          )
        })
    },
  },
  {
    id: 'shazbat',
    name: 'Shazbat',
    access: 'private',
    base: 'https://www.shazbat.tube/',
    fields: cookie,
    categories: [5000],
    async search(ctx) {
      const search = load((await ctx.request('/search?portlet=true&search=' + enc(ctx.q), xhr)).text)
      const results: Hit[] = []
      for (const show of search('div.show[data-id]').slice(0, 5).toArray()) {
        const $ = load(
          (
            await ctx.request(
              '/show?show_mode=torrents&portlet=true&tab=true&id=' + enc(search(show).attr('data-id')),
              xhr,
            )
          ).text,
        )
        for (const el of $('tr.eprow').toArray()) {
          const tr = $(el),
            cells = tr.children('td')
          results.push(
            hit(
              {
                name: cells.eq(2).clone().children().remove().end().text(),
                size: cells.eq(3).text(),
                added: tr.find('.datetime').attr('data-timestamp'),
              },
              cells.eq(4).find('a[href^="load_torrent?"]').attr('href'),
            ),
          )
        }
      }
      return results
    },
  },
]
