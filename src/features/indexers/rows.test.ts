import { expect, test } from 'vitest'
import type { Entry } from '../../../shared/catalog'
import type { Definition } from '../../shared/api'
import { definitionRow, siteRow, visible } from './rows'

const base: Entry = {
  id: 'example',
  name: 'Example',
  access: 'private',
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
    auth: 'cookie' as const,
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
    note: '需配置 I2P 专用出口',
  })
  expect(siteRow([{ ...base, route: 'i2p' }], { 'bt:Jackett:0:example': ['home'] }).action.type).toBe('add')
  expect(siteRow([{ ...base, reason: 'search' }], {})).toMatchObject({
    action: { type: 'none' },
    note: '暂不支持站点搜索',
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
