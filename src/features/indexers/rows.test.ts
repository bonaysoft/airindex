import { expect, test } from 'vitest'
import type { Entry } from '../../../shared/catalog'
import type { Definition } from '../../shared/api'
import { setLocale } from '../../shared/i18n'
import { definitionRow, facts, siteRow, visible } from './rows'

const base: Entry = {
  id: 'example',
  name: 'Example',
  access: 'private',
  language: 'en-US',
  home: 'https://example.org/',
  categories: ['Movies'],
  source: 'Jackett/Jackett',
  revision: 'a'.repeat(40),
  version: 0,
  path: 'example.yml',
  sha256: 'b'.repeat(64),
  reason: 'supported',
}
const music = (d: Partial<Definition>): Definition => ({
  id: 'netease',
  name: '网易云音乐',
  type: 'music',
  browserSync: false,
  importable: false,
  required: false,
  fields: [],
  qualities: [],
  ...d,
})

test('[spec: cookiecloud/sign-in-link] offer sign-in for synced sites and a form only for the rest', () => {
  const synced = { ...base, auth: 'form' as const, browserSync: true as const, site: 'https://example.org/' }
  const manual = {
    ...base,
    source: 'Prowlarr/Indexers' as const,
    version: 11,
    auth: 'get' as const,
    fields: ['apikey'],
  }
  expect(siteRow([synced, manual], {}).action).toEqual({ type: 'signin', href: 'https://example.org/' })
  expect(siteRow([synced, manual], {}).platform).toBe('bt:Jackett:0:example')
  expect(siteRow([{ ...base, reason: 'login' }, manual], {}).action).toMatchObject({
    type: 'add',
    definition: { id: 'bt:Prowlarr:11:example', required: true, fields: ['apikey'] },
  })
  expect(siteRow([{ ...base, route: 'i2p' }], {})).toMatchObject({
    action: { type: 'none' },
    note: 'Needs a dedicated I2P exit',
  })
  expect(siteRow([{ ...base, route: 'i2p' }], { 'bt:Jackett:0:example': ['home'] }).action.type).toBe('add')
  expect(siteRow([{ ...base, reason: 'search' }], {})).toMatchObject({
    action: { type: 'none' },
    note: 'Site search is not supported yet',
  })
  expect(definitionRow(music({ browserSync: true, signIn: 'https://music.163.com/' })).action).toEqual({
    type: 'signin',
    href: 'https://music.163.com/',
  })
  expect(definitionRow(music({ id: 'jamendo', required: true })).action.type).toBe('add')
})

test('[spec: definitions/catalog] search by name and filter by access, usable sites first', () => {
  const rows = [
    siteRow([{ ...base, reason: 'search' }], {}),
    siteRow([{ ...base, id: 'semi', name: 'Semi Tracker', access: 'semi-private' }], {}),
    siteRow([{ ...base, id: 'open', name: 'Open Example', access: 'public' }], {}),
    definitionRow(music({})),
  ]
  expect(visible(rows, ' EXAM ', '').map((r) => r.key)).toEqual(['open', 'example'])
  expect(visible(rows, '', 'private').map((r) => r.key)).toEqual(['semi', 'example'])
  expect(visible(rows, '', 'public').map((r) => r.key)).toEqual(['open'])
  expect(visible(rows, '网易', 'music').map((r) => r.key)).toEqual(['netease'])
  expect(visible(rows, 'missing', '')).toEqual([])
})

test('[spec: definitions/facts] every site shows its categories and language and can be narrowed by category', () => {
  const anime = siteRow([{ ...base, id: 'anime', categories: ['TV', 'Other'], language: 'zh-CN' }], {})
  const general = siteRow([{ ...base, categories: ['Movies', 'TV', 'Audio', 'Books'] }], {})
  expect(facts(anime.about!)).toBe('TV, Other · Chinese')
  expect(facts(general.about!)).toBe('Movies, TV, Music and 1 more · English')
  setLocale('zh')
  expect(facts(anime.about!)).toBe('剧集、其他 · 中文')
  expect(facts(general.about!)).toBe('电影、剧集、音乐等 4 类 · 英语')
  setLocale('en')
  expect(anime.about?.home).toBe('https://example.org/')
  expect(visible([anime, general], '', 'private', 'TV').map((r) => r.key)).toEqual(['anime', 'example'])
  expect(visible([anime, general], '', 'private', 'Audio').map((r) => r.key)).toEqual(['example'])
})
