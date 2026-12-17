import { type Category, type Entry, platformId, reasons } from '../../../shared/catalog'
import type { Definition } from '../../shared/api'

export type Kind = 'music' | Entry['access']
type Action = { type: 'signin'; href: string } | { type: 'add'; definition: Definition } | { type: 'none' }
export type Row = {
  key: string
  name: string
  search: string
  kind: Kind
  note: string
  action: Action
  rank: number
  platform?: string
  about?: About
}
export type About = Pick<Entry, 'description' | 'home' | 'categories'> & { language?: string }

export const categoryNames: Record<Category, string> = {
  Movies: '电影',
  TV: '剧集',
  Audio: '音乐',
  Books: '图书',
  PC: '软件',
  Console: '游戏',
  XXX: '成人',
  Other: '其他',
}
const languages = new Intl.DisplayNames(['zh-CN'], { type: 'language' })
export const languageName = (tag: string) => languages.of(tag.split('-')[0]) ?? tag

export function facts({ categories, language }: About, shown = 3) {
  const names = categories.map((c) => categoryNames[c])
  const more = names.length > shown ? `等 ${names.length} 类` : ''
  return [names.slice(0, shown).join('、') + more, language && languageName(language)].filter(Boolean).join(' · ')
}

export type Filter = '' | 'public' | 'private' | 'music'
const routeLabels = { http: 'HTTP', local: '内网', i2p: 'I2P' }
const actionLabels = { thanks: '致谢', comment: '评论', login: '重新登录' }

export function siteRow(group: Entry[], routes: Record<string, string[]>): Row {
  const ready = (item: Entry) => item.reason === 'supported' && (!item.route || !!routes[platformId(item)]?.length)
  const { description, language, home, categories } = group[0]
  const base = {
    key: group[0].id,
    name: group[0].name,
    search: group.map((i) => `${i.name} ${i.id}`).join(' '),
    about: { description, language, home, categories },
  }
  const kind = group[0].access
  const synced = group.find((item) => ready(item) && item.browserSync && item.site)
  if (synced?.site)
    return {
      ...base,
      kind,
      note: 'CookieCloud 同步',
      action: { type: 'signin', href: synced.site },
      rank: 0,
      platform: platformId(synced),
    }
  const item = group.find(ready)
  if (item)
    return {
      ...base,
      kind,
      note: item.action
        ? `取种需确认${actionLabels[item.action]}`
        : item.privateHash
          ? '仅交付磁链'
          : item.auth
            ? '手动填写凭据'
            : '无需登录',
      action: {
        type: 'add',
        definition: {
          id: platformId(item),
          probe: item.probe,
          action: item.action,
          route: item.route,
          allowedExits: item.route ? routes[platformId(item)] : undefined,
          name: item.name,
          type: 'site',
          browserSync: false,
          importable: false,
          auth: item.auth,
          required: !!item.auth,
          fields: item.fields ?? [],
          qualities: [],
        },
      },
      rank: 0,
    }
  const routed = group.find((i) => i.reason === 'supported' && i.route)
  return {
    ...base,
    kind,
    note: routed?.route ? `需配置 ${routeLabels[routed.route]} 专用出口` : reasons[group[0].reason],
    action: { type: 'none' },
    rank: routed ? 1 : 2,
  }
}

export function definitionRow(d: Definition): Row {
  const base = {
    key: d.id,
    name: d.name,
    search: `${d.name} ${d.id}`,
    about: d.home && d.categories ? { home: d.home, categories: d.categories } : undefined,
  }
  const kind: Kind = d.type === 'music' ? 'music' : (d.access ?? (d.required ? 'private' : 'public'))
  if (d.browserSync && d.signIn)
    return {
      ...base,
      kind,
      note: 'CookieCloud 同步',
      action: { type: 'signin', href: d.signIn },
      rank: 0,
      platform: d.id,
    }
  if (d.allowedExits?.length === 0) return { ...base, kind, note: '需配置专用出口', action: { type: 'none' }, rank: 1 }
  return {
    ...base,
    kind,
    note: d.required ? '手动填写凭据' : d.importable ? '可选填写凭据' : '无需登录',
    action: { type: 'add', definition: d },
    rank: 0,
  }
}

export function visible<T extends Row>(rows: T[], query: string, filter: Filter, category?: Category) {
  const needle = query.trim().toLowerCase()
  return rows
    .filter(
      (row) =>
        (!filter || row.kind === filter || (filter === 'private' && row.kind === 'semi-private')) &&
        (!category || !!row.about?.categories.includes(category)) &&
        row.search.toLowerCase().includes(needle),
    )
    .sort((a, b) => a.rank - b.rank)
}
