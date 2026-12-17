import { type C, digest, random, seal } from '../auth'
import { browserCookie, browserSites, searchSite } from '../cardigann'
import { session } from '../cardigann/session'
import { type BrowserCookie, cookieReader } from '../cookies'
import { assertTrackerExit, type Connection, connection, insertIndexer, rows, uuid7 } from '../indexers'
import { adapters } from '../native'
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
  const insecure = cookieReader(cookies.filter((cookie) => cookie.secure === false))
  const found: Candidate[] = []
  const unusable = new Set<string>()
  for (const definition of musicCatalogues) {
    const account = definition.platform.browser?.fromCookies(read)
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
    const header = browserCookie(rule, rule.base.startsWith('https:') ? read : insecure)
    const account = header && adapters.has(platform) ? { cookie: header } : header
    if (!account) {
      unusable.add(platform)
      continue
    }
    found.push({
      platform,
      name: rule.name ?? platform,
      account,
      verify: async () => {
        if (rule.login?.test) await session(rule, account)
        else if (!(await searchSite(platform, rule.probe ?? 'Ubuntu', [], true, account)).length) return null
        return { displayName: '站点已登录', externalAccountId: await digest(rule.base), avatarUrl: null }
      },
    })
  }
  return { found, unusable }
}

async function settle(c: C, { id: sync, exit }: Sync, candidate: Candidate, all: Row[]) {
  const managed = all.find((r) => r.cookie_sync_id === sync && r.platform === candidate.platform)
  const tracker = candidate.platform.startsWith('bt:')
  const unmanaged = all.filter((r) => !r.cookie_sync_id && r.platform === candidate.platform)
  let row = managed ?? unmanaged.find((r) => (tracker ? r.exit_name === exit : !r.credentials_encrypted))
  let saved = row ? await connection(c, row) : null
  if (managed && saved && JSON.stringify(saved.account) === JSON.stringify(candidate.account)) return false
  assertTrackerExit(c, candidate.platform, row?.exit_name ?? exit)
  const profile = await withExit(c, row?.exit_name ?? exit, candidate.verify, row?.revision)
  if (!profile) throw new Error('Sign-in rejected')
  if (!row && !tracker) {
    for (const existing of unmanaged) {
      if (existing.exit_name !== exit) continue
      const previous = await connection(c, existing)
      if (previous?.profile.externalAccountId === profile.externalAccountId) {
        row = existing
        saved = previous
        break
      }
    }
  }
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
  const inserted = await insertIndexer(
    c,
    {
      id,
      platform: candidate.platform,
      name: candidate.name,
      exit,
      credentials: await seal(c, `source:${id}`, value),
    },
    sync,
  )
  return !!inserted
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
