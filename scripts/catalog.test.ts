import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { inspect, maxBytes } from '../server/cardigann/inspect'
import { matches } from '../shared/catalog'
import { publish, rollback, summarize, update } from './catalog.mjs'

const fixture = `id: example
name: Example
type: public
description: Example
language: en-US
encoding: UTF-8
links: [https://example.org/]
caps: {}
settings: []
search: {}
`
const parse = (text: string) => inspect(new TextEncoder().encode(text))
const jackett = { source: 'Jackett/Jackett', revision: 'a'.repeat(40), sha256: '0'.repeat(64) }
const prowlarr = { ...jackett, source: 'Prowlarr/Indexers' }
const site = { ...parse(fixture), ...jackett, path: 'example.yml', version: 0 }
const old = { ...site, ...prowlarr, version: 11 }
const latest = { ...old, version: 12, path: 'v12/example.yml' }
const first = { pin: jackett, entries: [site] }
const second = { pin: prowlarr, entries: [old, latest] }

test('[spec: definitions/catalog] count each release and search only matching access', () => {
  const result = summarize([first, second])
  expect(result.releases).toMatchObject([
    { total: 1, duplicates: 0, supported: 0, incompatible: { search: 1 } },
    { total: 2, duplicates: 1, supported: 0, incompatible: { search: 2 } },
  ])
  expect(matches(result.sites[0], ' EXAM ', 'public')).toBe(true)
  expect(matches(result.sites[0], 'example', 'private')).toBe(false)
  expect(matches(result.sites[0], 'missing', '')).toBe(false)
  expect(parse(fixture + 'login: {}').reason).toBe('login')
  expect(parse(fixture + 'download: {}').reason).toBe('download')
})

test('[spec: definitions/update] source and numeric version precedence ignore input order and retain alternatives', () => {
  expect(summarize([second, first]).sites).toEqual([[site, latest, old]])
  expect(summarize([{ ...second, entries: [latest, old] }]).sites).toEqual([[latest, old]])
})

test('[spec: definitions/update] corrupt updates leave the active file intact and rollback restores the last distinct catalogue', async () => {
  const dir = await mkdtemp('.catalog-')
  try {
    const current = async () => JSON.parse(await readFile(dir + '/cardigann.json', 'utf8'))
    const before = summarize([first])
    const after = summarize([first, second])
    await writeFile(dir + '/instances', 'saved')
    await publish(dir, before)
    await expect(update(dir, async () => Buffer.from('corrupt'))).rejects.toThrow('checksum')
    expect(await current()).toEqual(before)
    await publish(dir, after)
    await publish(dir, after)
    expect(await current()).toEqual(after)
    await rollback(dir)
    expect(await current()).toEqual(before)
    expect(await readFile(dir + '/instances', 'utf8')).toBe('saved')
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
})

test('[spec: definitions/reject] reject unsafe YAML and never expose an executable search', () => {
  for (const input of [
    fixture + 'unknown: true',
    fixture.replace('search: {}', 'search: {fields: {title: {filters: [{name: execute}]}}}'),
    fixture.replace('search: {}', 'search: {exec: run}'),
    fixture + 'login: &loop [*loop]',
    fixture + 'login: !!js/function "function(){}"',
    fixture + 'id: override',
    fixture + '---\nid: another',
    fixture + ' '.repeat(maxBytes),
    fixture + 'login: ' + '['.repeat(55) + ']'.repeat(55),
  ]) {
    expect(() => parse(input)).toThrow()
  }
  expect(parse(fixture.replace('search: {}', 'search: {inputs: {q: "{{ .Query.Q }}"}}'))).toEqual({
    id: 'example',
    name: 'Example',
    access: 'public',
    reason: 'search',
  })
})
