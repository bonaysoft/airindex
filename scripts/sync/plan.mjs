import { appendFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import { buildCatalog, download, releases } from '../catalog.mjs'
import { platformId } from '../../shared/catalog.ts'

export const sha256 = (value) => createHash('sha256').update(value).digest('hex')
export function snapshot({ sites, releases }) {
  const access = {}
  for (const key of ['public', 'private', 'semi-private'])
    access[key] = sites.filter((group) => group.some((v) => v.access === key)).length
  return {
    releases: releases.map(({ source, revision, sha256, total, duplicates }) => ({
      source,
      revision,
      sha256,
      count: total,
      sites: total - duplicates,
    })),
    sites: sites.length,
    access,
    publicVersions: sites.flat().filter((v) => v.access === 'public').length,
  }
}
function deliveryFields(fields) {
  const keys = new Set(['download', 'details', 'magnet', 'infohash'])
  for (const key of keys) {
    const field = fields[key]
    if (!field) continue
    for (const match of JSON.stringify(field).matchAll(/\.Result\.([\w-]+)/g)) keys.add(match[1])
  }
  return Object.entries(fields).filter(([key]) => keys.has(key))
}
function sensitive(rule) {
  const { base, login, fields, action, route, privateHash, search, download } = rule
  const references = []
  function visit(obj, path) {
    if (
      typeof obj === 'string' &&
      /\.Config\.(?:apikey|passkey|cookie|password|pass|csrf_token|useragent)\b/i.test(obj)
    )
      references.push([path, obj])
    if (obj && typeof obj === 'object') for (const [key, val] of Object.entries(obj)) visit(val, path + '.' + key)
  }
  visit({ search, download }, '')
  return {
    login,
    fields,
    route,
    action,
    privateHash,
    base: login || route ? base : undefined,
    headers: search.headers,
    downloadHeaders: download?.headers,
    before: download?.before,
    method: download?.method,
    destinations:
      login || route
        ? {
            download,
            fields: deliveryFields(search.fields),
            rows: search.rows,
            paths: search.paths,
            inputs: search.inputs,
            vars: rule.vars,
            encoding: rule.encoding,
          }
        : undefined,
    references,
  }
}
function versions(catalog) {
  const records = new Map()
  for (const entry of catalog.batches.flatMap((b) => b.entries)) {
    const key = platformId(entry)
    if (records.has(key)) throw Error('Duplicate platform ' + key)
    records.set(key, entry)
  }
  return records
}
export function compare(current, candidate) {
  const old = versions(current),
    next = versions(candidate)
  const before = new Set([...old.values()].map((v) => v.id)),
    after = new Set([...next.values()].map((v) => v.id))
  const added = [...after.difference(before)].sort(),
    removed = [...before.difference(after)].sort()
  const changes = new Set(),
    review = []
  for (const [key, v] of old)
    if (!next.has(key)) {
      review.push('Removed version ' + key)
      changes.add(v.id)
    }
  for (const [key, v] of next) {
    const prev = old.get(key)
    if (!v.rule || v.reason !== 'supported') review.push('Incompatible ' + key + ' ' + (v.diagnostic ?? v.reason))
    if (prev?.sha256 === v.sha256 && same(prev.rule, v.rule)) continue
    changes.add(v.id)
    if (!prev || !prev.rule || !v.rule) continue
    if (!same(prev.patched, v.patched)) review.push('Upstream changed an overridden field ' + key)
    if (prev.access !== v.access || !same(sensitive(prev.rule), sensitive(v.rule)))
      review.push('Authentication, request destination or action changed ' + key)
  }
  const updated = [...changes].filter((id) => before.has(id) && after.has(id)).sort()
  return { added, updated, removed, review }
}
export async function latest(source) {
  const response = await fetch('https://api.github.com/repos/' + source + '/commits/HEAD', {
    headers: {
      'User-Agent': 'tracker-catalog-sync',
      ...(process.env.GH_TOKEN ? { Authorization: 'Bearer ' + process.env.GH_TOKEN } : {}),
    },
    signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) throw Error(source + ' HEAD ' + response.status)
  const { sha } = await response.json()
  if (!/^[a-f0-9]{40}$/.test(sha)) throw Error('Invalid upstream revision')
  return sha
}
export async function plan(head = latest, load = download) {
  const pins = await Promise.all(releases.map(async (pin) => ({ ...pin, revision: await head(pin.source) })))
  if (pins.every((p, i) => p.revision === releases[i].revision)) return null
  const cache = new Map()
  const cached = async (pin) => {
    if (!cache.has(pin.revision)) cache.set(pin.revision, await load(pin))
    return cache.get(pin.revision)
  }
  const current = await buildCatalog(releases, cached)
  for (const [i, pin] of pins.entries()) {
    if (pin.revision === releases[i].revision) continue
    pin.sha256 = sha256(await cached(pin))
    delete pin.count
    delete pin.sites
  }
  try {
    const candidate = await buildCatalog(pins, cached)
    const diff = compare(current, candidate)
    if (!Object.values(diff).some((items) => items.length)) return null
    return { lock: snapshot(candidate.data), digest: sha256(JSON.stringify(candidate.data)), ...diff }
  } catch (error) {
    const messages = []
    for (let e = error; e && messages.length < 4; e = e.cause) messages.push(e.message)
    return {
      lock: { releases: pins },
      added: [],
      updated: [],
      removed: [],
      review: ['Cannot compile candidate: ' + messages.join(' / ')],
    }
  }
}
if (import.meta.main) {
  const result = await plan()
  if (process.env.GITHUB_OUTPUT) {
    const json = JSON.stringify(result)
    if (json.length > 100000) throw Error('Oversized change set')
    appendFileSync(process.env.GITHUB_OUTPUT, 'plan=' + json + '\n')
  }
  console.log(JSON.stringify(result, null, 2))
}
