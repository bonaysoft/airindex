import { expect, test, vi } from 'vitest'
import { compare, plan, sha256 } from './plan.mjs'
import { releases } from '../catalog.mjs'
import { deployment, preview, ready, report, live } from './github.mjs'

const rule = {
  base: 'https://a.test/',
  fields: ['apikey'],
  login: { method: 'get' },
  search: { paths: [{ path: 'search' }], fields: { title: { selector: 'a' } } },
}
const first = {
  id: 'alice',
  version: 0,
  source: 'Jackett/Jackett',
  access: 'private',
  rule,
  reason: 'supported',
  sha256: 'a',
}
const batch = (...entries: unknown[]) => ({ batches: [{ entries }] })
const baseline = batch(first)
test('[spec: cardigann/sync] no network download or branch update for identical pins', async () => {
  const load = vi.fn()
  expect(await plan((source: string) => releases.find((p) => p.source === source)!.revision, load)).toBeNull()
  expect(load).not.toHaveBeenCalled()
  expect(compare(baseline, baseline)).toEqual({ added: [], updated: [], removed: [], review: [] })
})
test('[spec: cardigann/sync] count changed sites once and accept a selector change', () => {
  const edited = structuredClone(first)
  edited.rule.search.fields.title.selector = 'span'
  const changes = compare(baseline, batch(edited, { ...first, id: 'new' }, { ...first, id: 'new', version: 1 }))
  expect(changes).toEqual({ added: ['new'], updated: ['alice'], removed: [], review: [] })
})
test('[spec: cardigann/review] require a person for removed versions, credentials, incompatible rules and local conflicts', () => {
  for (const edited of [
    { ...first, rule: undefined, reason: 'search' },
    { ...first, rule: { ...rule, base: 'https://other.test/' } },
    { ...first, rule: { ...rule, login: { method: 'post' } } },
    { ...first, rule: { ...rule, search: { ...rule.search, fields: { link: { text: '{{ .Config.apikey }}' } } } } },
    { ...first, rule: { ...rule, search: { ...rule.search, paths: [{ path: 'new' }] } } },
    { ...first, rule: { ...rule, download: { before: { method: 'post' } } } },
    { ...first, patched: ['upstream'] },
    { ...first, version: 1 },
  ]) {
    const result = compare(baseline, batch({ ...edited, sha256: 'b' }))
    expect(result.review.length).toBeGreaterThan(0)
    expect(report({ ...result, lock: { releases } })).toContain('Manual review')
  }
  const removed = compare(baseline, batch())
  expect(removed.removed).toEqual(['alice'])
  expect(removed.review).toHaveLength(1)
})
test('[spec: cardigann/publish] merge only the tested branch, base and sole lock change after a successful preview', () => {
  const name = 'Workers Builds: example'
  const run = { name, details_url: 'https://dash.cloudflare.com/example', status: 'completed', conclusion: 'success' }
  expect(preview([run], name)).toBe(true)
  expect(preview([], name)).toBe(false)
  expect(preview([{ ...run, status: 'queued' }], name)).toBe(false)
  expect(preview([{ ...run, details_url: 'https://example.invalid' }], name)).toBe(false)
  expect(() => preview([{ ...run, conclusion: 'failure' }], name)).toThrow()
  const pr = {
    state: 'open',
    title: 'chore: sync upstream tracker definitions',
    body: '<!-- tracker-catalog-sync -->',
    changed_files: 1,
    mergeable: true,
    mergeable_state: 'clean',
    head: { sha: 'head', ref: 'automation/tracker-catalog', repo: { full_name: 'test' } },
    base: { sha: 'base', ref: 'main' },
  }
  expect(ready(pr, 'head', 'base', 'test')).toBe(true)
  expect(ready(pr, 'changed', 'base', 'test')).toBe(false)
  expect(ready(pr, 'head', 'updated', 'test')).toBe(false)
  for (const delta of [
    { changed_files: 2 },
    { draft: true },
    { state: 'closed' },
    { mergeable_state: 'blocked' },
    { title: 'manual review' },
  ])
    expect(ready({ ...pr, ...delta }, 'head', 'base', 'test')).toBe(false)
})
test('[spec: cardigann/publish] production requires both exact catalogue bytes and a healthy worker', async () => {
  const config = 'name = "test"\nroutes = [{ pattern = "worker.test", custom_domain = true }]'
  const { origin, check } = deployment(config, {})
  expect(check).toBe('Workers Builds: test')
  expect(origin).toBe('https://worker.test')
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response('old'))
    .mockResolvedValueOnce(new Response('new'))
    .mockResolvedValueOnce(Response.json({ ok: false }))
    .mockResolvedValueOnce(new Response('new'))
    .mockResolvedValueOnce(Response.json({ ok: true }))
  for (const expected of [false, false, true]) expect(await live(origin, sha256('new'), fetch)).toBe(expected)
})

test('[spec: cardigann/sync] refresh the same open PR and leave manual drafts alone', async () => {
  vi.stubEnv('GITHUB_REPOSITORY', 'owner/project')
  vi.stubEnv('GITHUB_SHA', 'base')
  vi.resetModules()
  try {
    const { publish } = await import('./github.mjs')
    const plan = { lock: { releases }, review: [], added: [], removed: [], updated: ['one'] }
    let pr: any
    const calls: string[] = []
    const api = async (path: string, method: string, fields: any) => {
      if (path.startsWith('pulls?')) return pr ? [pr] : []
      if (path.startsWith('git/ref')) return { object: { sha: 'base' } }
      calls.push(method)
      pr = { ...fields, number: 3, head: { sha: 'head', repo: { full_name: 'owner/project' } } }
      return pr
    }
    const push = vi.fn(() => 'head')
    await publish(plan, api, push)
    await publish({ ...plan, review: ['Removal'] }, api, push)
    expect(calls).toEqual(['POST', 'PATCH'])
    expect(pr.title).toContain('[Review]')
    pr.draft = true
    await expect(publish(plan, api, push)).rejects.toThrow('manual control')
    expect(push).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllEnvs()
  }
})
