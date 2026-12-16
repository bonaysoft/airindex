import { type C, digest, random, seal } from '../auth'
import { browserCookie, browserSites } from '../cardigann'
import { session } from '../cardigann/session'
import { type BrowserCookie, cookieReader } from '../cookies'
import { type Connection, connection, rows, uuid7 } from '../indexers'
import { withExit } from '../network'
import { musicCatalogues } from '../providers'

type Candidate = {
  platform: string
  name: string
  account: unknown
  verify: () => Promise<Connection['profile'] | null>
}
type Row = Awaited<ReturnType<typeof rows>>[number]
type Sync = { id: string; exit: string }

function candidates(cookies: BrowserCookie[]) {
  const read = cookieReader(cookies)
  const found: Candidate[] = []
  const unusable = new Set<string>()
  for (const definition of musicCatalogues) {
    const account = definition.platform.fromCookies?.(read)
    if (account)
      found.push({
        platform: definition.id,
        name: definition.name,
        account,
        verify: () => definition.platform.open(account).account(),
      })
  }
  for (const [platform, rule] of browserSites()) {
    if (!Object.keys(read(new URL(rule.base).hostname)).length) continue
    const account = browserCookie(rule, read)
    if (!account) {
      unusable.add(platform)
      continue
    }
    found.push({
        platform,
        name: rule.name ?? platform,
        account,
        verify: async () => {
          await session(rule, account)
          return { displayName: '站点已登录', externalAccountId: await digest(rule.base), avatarUrl: null }
        },
      })
  }
  return { found, unusable }
}

async function settle(c: C, { id: sync, exit }: Sync, candidate: Candidate, all: Row[]) {
  const managed = all.find((r) => r.cookie_sync_id === sync && r.platform === candidate.platform)
  const row = managed ?? all.find((r) => !r.cookie_sync_id && r.platform === candidate.platform)
  const saved = row ? await connection(c, row) : null
  if (managed && saved && JSON.stringify(saved.account) === JSON.stringify(candidate.account)) return false
  const profile = await withExit(c, row?.exit_name ?? exit, candidate.verify, row?.revision)
  if (!profile) throw new Error('Sign-in rejected')
  const value = { account: candidate.account, profile }
  const now = Date.now()
  if (row) {
    const kept = saved?.profile.externalAccountId === profile.externalAccountId ? 1 : 0
    const updated = await c.env.DB.prepare(
      'UPDATE indexers SET cookie_sync_id=?,credentials_encrypted=?,generation=CASE WHEN ? THEN generation ELSE ? END,updated_at=? WHERE id=? AND revision=? AND credentials_encrypted IS ? AND deleted_at IS NULL AND (cookie_sync_id IS NULL OR cookie_sync_id=?) AND EXISTS(SELECT 1 FROM cookie_syncs WHERE id=? AND deleted_at IS NULL) RETURNING id',
    )
      .bind(
        sync,
        await seal(c, `source:${row.id}`, value),
        kept,
        random(),
        now,
        row.id,
        row.revision,
        row.credentials_encrypted,
        sync,
        sync,
      )
      .first()
    if (!updated) throw new Error('Indexer changed during sync')
    return true
  }
  const id = uuid7()
  const inserted = await c.env.DB.prepare(
    "INSERT INTO indexers(id,platform,name,status,exit_name,revision,generation,credentials_encrypted,cookie_sync_id,created_at,updated_at) SELECT ?,?,?,'enabled',?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM cookie_syncs WHERE id=? AND deleted_at IS NULL) ON CONFLICT DO NOTHING",
  )
    .bind(
      id,
      candidate.platform,
      candidate.name,
      exit,
      random(),
      random(),
      await seal(c, `source:${id}`, value),
      sync,
      now,
      now,
      sync,
    )
    .run()
  return inserted.meta.changes > 0
}

export async function apply(c: C, target: Sync, cookies: BrowserCookie[]) {
  const sync = target.id
  const { found, unusable } = candidates(cookies)
  const all = await rows(c)
  const results = await Promise.allSettled(found.map((candidate) => settle(c, target, candidate, all)))
  const present = new Set([...found.map((candidate) => candidate.platform), ...unusable])
  const gone = all.filter((r) => r.cookie_sync_id === sync && r.credentials_encrypted && !present.has(r.platform))
  for (const row of gone)
    await c.env.DB.prepare(
      'UPDATE indexers SET credentials_encrypted=NULL,generation=?,updated_at=? WHERE id=? AND cookie_sync_id=? AND credentials_encrypted IS ? AND deleted_at IS NULL',
    )
      .bind(random(), Date.now(), row.id, sync, row.credentials_encrypted)
      .run()
  console.log(
    JSON.stringify({
      event: 'cookiecloud.sync',
      sites: found.length,
      updated: results.filter((r) => r.status === 'fulfilled' && r.value).length,
      rejected: found.filter((_, i) => results[i].status === 'rejected').map((candidate) => candidate.platform),
      unusable: [...unusable],
      signedOut: gone.length,
    }),
  )
}
