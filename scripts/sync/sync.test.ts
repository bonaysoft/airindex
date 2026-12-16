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

test('[spec: cardigann/review] authenticate only reviewed download paths and their transitive selectors', () => {
  const site = (path: string, selector: string) =>
    batch({
      ...first,
      rule: {
        ...rule,
        search: {
          ...rule.search,
          fields: {
            _id: { selector },
            download: { text: path + '?torrent={{ .Result._id }}' },
          },
        },
      },
    })
  const original = site('download.php', 'id')
  for (const candidate of [site('new-download.php', 'id'), site('download.php', 'other')])
    expect(compare(original, candidate).review).toHaveLength(1)
})

test('[spec: cardigann/publish] block a late base change or missing server-side protection', async () => {
  vi.stubEnv('GITHUB_REPOSITORY', 'owner/project')
  vi.stubEnv('GITHUB_SHA', 'base')
  vi.resetModules()
  try {
    const { merge } = await import('./github.mjs')
    const name = 'Workers Builds: example'
    const api = vi.fn(async (path: string) => {
      if (path.startsWith('commits/'))
        return {
          check_runs: [
            { name, details_url: 'https://dash.cloudflare.com/test', status: 'completed', conclusion: 'success' },
          ],
        }
      if (path === 'pulls/3')
        return {
          state: 'open',
          title: 'chore: sync upstream tracker definitions',
          body: '<!-- tracker-catalog-sync -->',
          changed_files: 1,
          mergeable: true,
          mergeable_state: 'clean',
          head: { sha: 'head', ref: 'automation/tracker-catalog', repo: { full_name: 'owner/project' } },
          base: { sha: 'base', ref: 'main' },
        }
      if (path === 'rules/branches/main')
        return [
          {
            type: 'required_status_checks',
            parameters: { strict_required_status_checks_policy: strict, required_status_checks: [{ context: name }] },
          },
        ]
      if (path === 'git/ref/heads/main') return { object: { sha: current } }
      if (path === 'pulls/3/merge') return { merged: true, sha: 'new' }
      throw Error(path)
    })
    let strict = false,
      current = 'changed'
    await expect(merge(3, 'head', name, api)).rejects.toThrow('strict')
    strict = true
    await expect(merge(3, 'head', name, api)).rejects.toThrow('Main changed')
    expect(api.mock.calls.some(([path]) => path.endsWith('/merge'))).toBe(false)
    current = 'base'
    expect(await merge(3, 'head', name, api)).toBe('new')
  } finally {
    vi.unstubAllEnvs()
  }
})

test('[spec: cardigann/publish] diagnose stale or blocked responses without logging response bodies', async () => {
  const digest = sha256('expected')
  const log = vi.fn()
  const read = vi
    .fn()
    .mockResolvedValueOnce(new Response('secret', { status: 403 }))
    .mockResolvedValueOnce(new Response('stale'))
    .mockResolvedValueOnce(new Response('expected'))
    .mockResolvedValueOnce(new Response('secret'))
  for (let i = 0; i < 3; i++) expect(await live('https://worker.test', digest, read, log)).toBe(false)
  expect(read.mock.calls[0][0].searchParams.get('revision')).toBe(digest)
  expect(read.mock.calls[0][1].headers['Cache-Control']).toBe('no-cache')
  expect(log).toHaveBeenCalledWith('/cardigann.json HTTP 403')
  expect(log).toHaveBeenCalledWith(expect.stringContaining(sha256('stale')))
  expect(log).toHaveBeenCalledWith('Worker healthy false')
  expect(JSON.stringify(log.mock.calls)).not.toContain('secret')
})

test('[spec: cardigann/publish] require the Cloudflare deployment for the exact merge SHA', async () => {
  const { deployed } = await import('./github.mjs')
  const sha = 'a'.repeat(40)
  const name = 'Workers Builds: example'
  const run = {
    name,
    app: { slug: 'cloudflare-workers-and-pages' },
    head_sha: sha,
    details_url: 'https://dash.cloudflare.com/example',
    status: 'completed',
    conclusion: 'success',
  }
  const check = (delta: object) => deployed(sha, name, async () => ({ check_runs: [{ ...run, ...delta }] }))
  expect(await check({})).toBe(true)
  expect(await check({ head_sha: 'b'.repeat(40) })).toBe(false)
  expect(await check({ app: { slug: 'other' } })).toBe(false)
  await expect(check({ conclusion: 'failure' })).rejects.toThrow()
  await expect(deployed('', name)).rejects.toThrow()
})
