import { HTTPException } from 'hono/http-exception'
import type { C } from './auth'
import type { rows } from './indexers'

type Source = Awaited<ReturnType<typeof rows>>[number]

export async function withRecovery<T>(c: C, row: Source, load: () => Promise<T>) {
  const now = Date.now()
  let retry = row.retry_at
  const version = [row.id, row.revision, row.generation]
  if (retry) {
    if (retry > now) throw new HTTPException(503)
    const lease = now + 150_000
    const claimed = await c.env.DB.prepare(
      'UPDATE indexers SET retry_at=? WHERE id=? AND revision=? AND generation=? AND retry_at=? AND deleted_at IS NULL RETURNING id',
    )
      .bind(lease, ...version, retry)
      .first()
    if (!claimed) throw new HTTPException(503)
    retry = lease
  }
  let value: T
  try {
    value = await load()
  } catch (error) {
    await c.env.DB.prepare(`UPDATE indexers SET search_failures=min(search_failures+1,8),
      retry_at=CASE WHEN search_failures=0 THEN 0 ELSE ? + min(1800000,30000 << (search_failures-1)) END
      WHERE id=? AND revision=? AND generation=? AND retry_at=? AND deleted_at IS NULL`)
      .bind(Date.now(), ...version, retry)
      .run()
    throw error
  }
  if (row.search_failures)
    await c.env.DB.prepare(
      'UPDATE indexers SET search_failures=0,retry_at=0 WHERE id=? AND revision=? AND generation=? AND retry_at=? AND deleted_at IS NULL',
    )
      .bind(...version, retry)
      .run()
  return value
}
