import { expect, test } from 'vitest'
import type { Source } from '@/shared/api'
import { byPlatform, instanceLabel } from '.'

const source = (s: Partial<Source>): Source => ({
  id: 'a',
  name: 'QQ 音乐',
  platform: 'qqmusic',
  exit: 'direct',
  enabled: true,
  connected: true,
  search: true,
  browserSync: true,
  importable: false,
  fields: [],
  required: false,
  qualities: [],
  ...s,
})

test('[spec: indexers/by-platform] instances of one platform are grouped once, across catalogue versions', () => {
  const groups = byPlatform([
    source({ id: 'alice', account: 'Alice' }),
    source({ id: 'linux', name: 'LinuxTracker', platform: 'bt:Jackett:0:linuxtracker' }),
    source({ id: 'bob', account: 'Bob', exit: 'home' }),
    source({ id: 'linux-home', name: 'LinuxTracker', platform: 'bt:Prowlarr:11:linuxtracker', exit: 'home' }),
  ])
  expect(groups.map((g) => [g.key, g.members.map((m) => m.id)])).toEqual([
    ['qqmusic', ['alice', 'bob']],
    ['linuxtracker', ['linux', 'linux-home']],
  ])
})

test('[spec: indexers/named-by-platform] an instance is labelled by its platform, account and exit', () => {
  expect(instanceLabel(source({ account: 'Alice' }))).toBe('QQ 音乐 · Alice')
  expect(instanceLabel(source({ account: 'Bob', exit: 'home' }))).toBe('QQ 音乐 · Bob · home')
  const tracker = source({ name: 'HDBits', platform: 'bt:NabMux:1:hdbitsapi', account: '站点已登录', exit: 'home' })
  expect(instanceLabel(tracker)).toBe('HDBits · home')
})
