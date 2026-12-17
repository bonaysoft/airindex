import { expect, test } from 'vitest'
import type { Source } from '@/shared/api'
import { attention, steps } from './model'

const source = (patch: Partial<Source>): Source => ({
  id: 'id',
  name: 'Indexer',
  platform: 'netease',
  exit: 'direct',
  enabled: true,
  connected: true,
  search: true,
  browserSync: false,
  importable: false,
  required: false,
  fields: [],
  qualities: [],
  ...patch,
})

test('[spec: overview/setup] show each step until indexers and a client key exist', () => {
  expect(steps([], 0)?.map((s) => [s.id, s.done, s.href])).toEqual([
    ['indexer', false, '/?page=indexers'],
    ['key', false, '/?page=clients'],
    ['client', false, '/?page=clients'],
  ])
  expect(steps([source({ enabled: false })], 1)?.map((s) => s.done)).toEqual([false, true, false])
  expect(steps([source({})], 0)?.map((s) => s.done)).toEqual([true, false, false])
  expect(steps([source({})], 1)).toBeNull()
})

test('[spec: overview/attention] list enabled indexers that need sign-in, an account or an exit', () => {
  const sources = [
    source({ id: 'healthy' }),
    source({ id: 'off', enabled: false, connected: false, browserSync: true }),
    source({ id: 'session', browserSync: true, connected: false, signIn: 'https://music.163.com/' }),
    source({ id: 'account', platform: 'bt:Jackett:0:x', required: true, connected: false }),
    source({ id: 'exit', exit: 'gone' }),
  ]
  expect(attention(sources, ['direct']).map(({ source, health }) => [source.id, health.label, health.fix])).toEqual([
    ['session', 'Browser sign-in expired', { label: 'Sign in', href: 'https://music.163.com/' }],
    ['account', 'Account needed', { label: 'Connect account' }],
    ['exit', 'Network exit unavailable', { label: 'Change exit' }],
  ])
})
