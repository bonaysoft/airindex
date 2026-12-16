import { upstreamRules } from './upstream.mjs'
import { adapters } from './adapters.mjs'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, rename, writeFile, rm } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { extract } from 'tar-stream'
import { inspect, maxBytes } from '../server/cardigann/inspect.ts'
import { browserSignIn, compile } from '../server/cardigann/rules.ts'
import { catalog, platformId } from '../shared/catalog.ts'

import lock from '../trackers.lock.json' with { type: 'json' }
export const releases = lock.releases
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')

export async function download({ source, revision }) {
  const response = await fetch('https://codeload.github.com/' + source + '/tar.gz/' + revision, {
    signal: AbortSignal.timeout(60000),
  })
  if (!response.ok) throw Error(source + ' ' + response.status)
  const chunks = []
  let length = 0
  for await (const chunk of response.body) {
    length += chunk.length
    if (length > 16 * 1024 * 1024) throw Error('Archive too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export async function inventory({ source, revision, sha256, count }, bytes, codes = new Map(), registry = adapters()) {
  if (hash(bytes) !== sha256) throw Error(source + ' checksum mismatch')
  const archive = extract()
  archive.end(gunzipSync(bytes, { maxOutputLength: 96 * 1024 * 1024 }))
  const entries = []
  for await (const file of archive) {
    const path = file.header.name.split('/').slice(1).join('/')
    if (source === 'Jackett/Jackett' && path === 'src/Jackett.Common/Models/TorznabCatType.cs') {
      const chunks = []
      for await (const chunk of file) chunks.push(chunk)
      for (const [, id, name] of Buffer.concat(chunks)
        .toString()
        .matchAll(/new TorznabCategory\((\d+), "([^"]+)"\)/g))
        codes.set(name, Number(id))
      continue
    }
    const match =
      source === 'Jackett/Jackett'
        ? /^src\/Jackett\.Common\/Definitions\/[^/]+\.ya?ml$/i.exec(path)
        : /^definitions\/v(\d+)\/[^/]+\.ya?ml$/i.exec(path)
    if (!match) {
      file.resume()
      continue
    }
    if (file.header.type !== 'file' || file.header.size > maxBytes) throw Error('Invalid entry ' + path)
    const chunks = []
    for await (const chunk of file) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    try {
      let rule, problem, patched
      const version = Number(match[1] ?? 0)
      const meta = inspect(body, (raw) => {
        const { input, policy, original } = registry.apply(raw, source, version)
        patched = original
        rule = compile(
          input,
          (reason, diagnostic) => {
            problem = { reason, diagnostic }
          },
          policy,
        )
        if (policy && !rule) throw Error('Incompatible site adapter ' + JSON.stringify(problem))
        return Boolean(rule)
      })
      entries.push({
        ...meta,
        patched,
        ...problem,
        probe: rule?.probe,
        route: rule?.route,
        action: rule?.action,
        privateHash: rule?.privateHash,
        fields: rule?.login ? rule.fields : undefined,
        auth: rule?.login?.method,
        browserSync: rule && browserSignIn(rule) ? true : undefined,
        site: rule?.base,
        rule,
        source,
        revision,
        version,
        path,
        sha256: hash(body),
      })
    } catch (error) {
      throw Error(path, { cause: error })
    }
  }
  if (!entries.length || (count !== undefined && entries.length !== count))
    throw Error(source + ' unexpected count ' + entries.length)
  return entries
}

export function summarize(batches) {
  const groups = new Map()
  const reports = batches.map(({ pin, entries }) => {
    const ids = new Set()
    const incompatible = {}
    for (const entry of entries) {
      ids.add(entry.id)
      if (entry.reason !== 'supported') incompatible[entry.reason] = (incompatible[entry.reason] ?? 0) + 1
      if (!groups.has(entry.id)) groups.set(entry.id, [])
      groups.get(entry.id).push(entry)
    }
    return {
      ...pin,
      total: entries.length,
      duplicates: entries.length - ids.size,
      supported: entries.filter((e) => e.reason === 'supported').length,
      incompatible,
    }
  })
  const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
  const sites = [...groups.values()].map((group) =>
    group.sort((a, b) => compare(a.source, b.source) || b.version - a.version || compare(a.path, b.path)),
  )
  sites.sort(([a], [b]) => compare(a.id, b.id))
  return catalog.parse({ releases: reports, sites })
}

export async function buildCatalog(pins, load = download) {
  const codes = new Map()
  const batches = []
  const registry = adapters()
  for (const pin of pins) batches.push({ pin, entries: await inventory(pin, await load(pin), codes, registry) })
  registry.verify()
  const data = summarize(batches)
  const rules = Object.fromEntries(
    batches.flatMap((b) => b.entries.filter((e) => e.rule).map((e) => [platformId(e), { ...e.rule, name: e.name }])),
  )
  for (const rule of Object.values(rules))
    for (const mapping of rule.categories) {
      mapping.code = codes.get(mapping.cat)
      if (!mapping.code) throw Error('Unknown category ' + mapping.cat)
    }
  return { data, rules, batches }
}

export async function update(dir, load = download) {
  if (!releases.every((pin) => Number.isSafeInteger(pin.count) && pin.count > 0))
    throw Error('Unverified definition count')
  const { data, rules } = await buildCatalog(releases, load)
  Object.assign(rules, upstreamRules(process.env.TRACKER_UPSTREAMS))
  await publish(dir, data, rules)
  console.table(
    data.releases.map(({ source, total, duplicates, supported, incompatible }) => ({
      source,
      total,
      duplicates,
      supported,
      ...incompatible,
    })),
  )
  console.log(
    data.sites.length,
    'sites,',
    data.releases.reduce((n, r) => n + r.total, 0) - data.sites.length,
    'duplicates',
  )
}

export async function publish(dir, data, rules = {}) {
  const json = JSON.stringify(catalog.parse(data))
  await mkdir(dir, { recursive: true })
  const privatePath = dir + '/rules.json'
  const target = dir + '/cardigann.json'
  const temp = target + '.' + crypto.randomUUID()
  try {
    await writeFile(temp, json)
    const current = await readFile(target, 'utf8').catch((error) => {
      if (error.code !== 'ENOENT') throw error
    })
    const compiled = JSON.stringify(rules)
    const old = await readFile(privatePath, 'utf8').catch((error) => {
      if (error.code !== 'ENOENT') throw error
    })
    if (current === json && compiled === old) return
    if (old) await writeFile(privatePath + '.previous', old)
    if (current) {
      await copyFile(target, temp + '.backup')
      await rename(temp + '.backup', target + '.previous')
    }
    await writeFile(privatePath, compiled)
    await rename(temp, target)
  } finally {
    await rm(temp, { force: true })
    await rm(temp + '.backup', { force: true })
  }
}
export async function rollback(dir) {
  await publish(
    dir,
    JSON.parse(await readFile(dir + '/cardigann.json.previous', 'utf8')),
    JSON.parse(await readFile(dir + '/rules.json.previous', 'utf8')),
  )
}
if (import.meta.main) {
  if (process.argv[2] === 'rollback') await rollback('artifacts')
  else if (process.argv[2] !== 'ensure' || !(await readFile('artifacts/rules.json').catch(() => null)))
    await update('artifacts')
}
