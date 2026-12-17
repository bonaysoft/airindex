import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { inspect, maxBytes } from '../server/cardigann/inspect'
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

test('[spec: definitions/catalog] count each release and report unsupported reasons', () => {
  const result = summarize([first, second])
  expect(result.releases).toMatchObject([
    { total: 1, duplicates: 0, supported: 0, incompatible: { search: 1 } },
    { total: 2, duplicates: 1, supported: 0, incompatible: { search: 2 } },
  ])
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
    description: 'Example',
    language: 'en-US',
    home: 'https://example.org/',
    categories: [],
    reason: 'search',
  })
})

test('[spec: definitions/facts] keep what each upstream definition says about its site', () => {
  const caps = 'caps: {categorymappings: [{id: 1, cat: TV/Anime}, {id: 2, cat: Movies/HD}, {id: 3, cat: TV}]}'
  expect(parse(fixture.replace('caps: {}', caps)).categories).toEqual(['Movies', 'TV'])
  expect(parse(fixture.replace('caps: {}', 'caps: {categories: {a: Audio/MP3}}')).categories).toEqual(['Audio'])
  expect(() => parse(fixture.replace('caps: {}', 'caps: {categories: {a: Comics}}'))).toThrow()
  expect(parse(fixture.replace('description: Example', 'description: ""')).description).toBeUndefined()
})

test('[spec: cardigann/isolation] a site correction can target one upstream version without mutating its siblings', async () => {
  const { adapters } = await import('./adapters.mjs')
  const dir = await mkdtemp('artifacts/adapter-')
  try {
    const input = { id: 'example', links: ['https://example.org/'], search: { rows: { selector: 'old' } } }
    const other = { ...input, id: 'neighbor' }
    const patch = {
      origin: input.links[0],
      patches: [{ source: 'Prowlarr/Indexers', version: 12, path: 'search.rows.selector', value: 'new' }],
    }
    const write = (config: unknown) => writeFile(dir + '/example.json', JSON.stringify(config))
    await write(patch)
    const registry = adapters(dir)
    expect(registry.apply(input, 'Jackett/Jackett', 0).input).toEqual(input)
    expect(registry.apply(input, 'Prowlarr/Indexers', 11).input).toEqual(input)
    expect(() => registry.verify()).toThrow('Unmatched')
    expect(registry.apply(input, 'Prowlarr/Indexers', 12).input.search.rows.selector).toBe('new')
    registry.verify()
    expect(registry.apply(other, 'Prowlarr/Indexers', 12).input).toBe(other)
    expect(input.search.rows.selector).toBe('old')
    expect(() => registry.apply({ ...input, links: ['https://changed.invalid/'] }, 'Prowlarr/Indexers', 12)).toThrow(
      'origin',
    )
    for (const path of ['search.rows.missing', 'search.__proto__.x', 'id']) {
      await write({ ...patch, patches: [{ path, value: 'new' }] })
      expect(() => adapters(dir).apply(input, 'Prowlarr/Indexers', 12)).toThrow()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
