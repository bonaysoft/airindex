import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { type C, digest, type Env, open, random, seal } from '../auth'
import { uuid7 } from '../indexers'
import { exitInput, exits } from '../network'
import { BodyTooLargeError, readBoundedBody } from '../providers/bounded-body'
import { type CryptoType, decrypt, snapshot, upload } from './protocol'
import { apply } from './sync'

const MAX_UPLOAD = 1_900_000
type Row = {
  id: string
  password_encrypted: string
  exit_name: string
  payload_encrypted: string | null
  crypto_type: CryptoType | null
  synced_at: number | null
  created_at: number
}
async function find(c: C, id: string) {
  const row = await c.env.DB.prepare('SELECT * FROM cookie_syncs WHERE id=? AND deleted_at IS NULL')
    .bind(id)
    .first<Row>()
  if (!row) throw new HTTPException(404)
  return { row, password: await open<string>(c, `cookie-sync:${row.id}`, row.password_encrypted) }
}
async function received(c: C) {
  let body = c.req.raw.body
  if (!body) throw new HTTPException(400)
  if (c.req.header('Content-Encoding') === 'gzip') body = body.pipeThrough(new DecompressionStream('gzip'))
  try {
    return JSON.parse(new TextDecoder().decode(await readBoundedBody(new Response(body), MAX_UPLOAD)))
  } catch (error) {
    throw new HTTPException(error instanceof BodyTooLargeError ? 413 : 400)
  }
}
async function opened(row: Row, password: string, encrypted: string, type: CryptoType) {
  try {
    return snapshot.parse(await decrypt(row.id, password, encrypted, type))
  } catch {
    throw new HTTPException(403)
  }
}

export const cookieCloud = new Hono<Env>()
cookieCloud.use('*', cors({ origin: '*', allowMethods: ['GET', 'POST'] }))
cookieCloud.post('/update', bodyLimit({ maxSize: MAX_UPLOAD }), async (c) => {
  const { uuid, encrypted, crypto_type } = upload.parse(await received(c))
  const { row, password } = await find(c, uuid)
  const data = await opened(row, password, encrypted, crypto_type)
  const now = Date.now()
  const taken = data.update_time.getTime()
  const fresh = await c.env.DB.prepare(
    'UPDATE cookie_syncs SET payload_encrypted=?,crypto_type=?,synced_at=?,updated_at=? WHERE id=? AND deleted_at IS NULL AND (synced_at IS NULL OR synced_at<?) RETURNING id',
  )
    .bind(encrypted, crypto_type, Math.min(taken, now), now, row.id, taken)
    .first()
  if (fresh) await apply(c, { id: row.id, exit: row.exit_name }, Object.values(data.cookie_data).flat())
  return c.json({ action: 'done' })
})
cookieCloud.on(['GET', 'POST'], '/get/:uuid', async (c) => {
  const { row, password } = await find(c, c.req.param('uuid'))
  if (!row.payload_encrypted || !row.crypto_type) throw new HTTPException(404)
  const body: Record<string, unknown> =
    c.req.method !== 'POST'
      ? {}
      : c.req.header('Content-Type')?.includes('json')
        ? await c.req.json()
        : await c.req.parseBody()
  const given = typeof body.password === 'string' ? body.password : undefined
  if (given === undefined) return c.json({ encrypted: row.payload_encrypted, crypto_type: row.crypto_type })
  if ((await digest(given)) !== (await digest(password))) throw new HTTPException(403)
  return c.json(await opened(row, password, row.payload_encrypted, row.crypto_type))
})

export async function listSyncs(c: C) {
  const { results } = await c.env.DB.prepare(
    'SELECT s.id,s.exit_name,s.created_at,s.synced_at,count(i.id) AS indexers FROM cookie_syncs s LEFT JOIN indexers i ON i.cookie_sync_id=s.id AND i.deleted_at IS NULL WHERE s.deleted_at IS NULL GROUP BY s.id ORDER BY s.created_at',
  ).all<{ id: string; exit_name: string; created_at: number; synced_at: number | null; indexers: number }>()
  return {
    endpoint: new URL('/cookiecloud', c.req.url).href,
    syncs: results.map((s) => ({
      id: s.id,
      exit: s.exit_name,
      createdAt: new Date(s.created_at).toISOString(),
      syncedAt: s.synced_at === null ? undefined : new Date(s.synced_at).toISOString(),
      indexers: s.indexers,
    })),
  }
}
export async function createSync(c: C) {
  const { exit } = exitInput.parse(await c.req.json())
  if (!exits(c).includes(exit)) throw new HTTPException(400)
  const id = uuid7()
  const password = random().slice(0, 22)
  const now = Date.now()
  await c.env.DB.prepare(
    'INSERT INTO cookie_syncs(id,password_encrypted,exit_name,created_at,updated_at) VALUES(?,?,?,?,?)',
  )
    .bind(id, await seal(c, `cookie-sync:${id}`, password), exit, now, now)
    .run()
  return { id, password, exit, endpoint: new URL('/cookiecloud', c.req.url).href }
}
export async function removeSync(c: C, id: string) {
  const now = Date.now()
  const [removed] = await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE cookie_syncs SET password_encrypted='',payload_encrypted=NULL,deleted_at=?,updated_at=? WHERE id=? AND deleted_at IS NULL",
    ).bind(now, now, id),
    c.env.DB.prepare(
      'UPDATE indexers SET cookie_sync_id=NULL,credentials_encrypted=NULL,generation=?,revision=?,updated_at=? WHERE cookie_sync_id=? AND deleted_at IS NULL',
    ).bind(random(), random(), now, id),
  ])
  if (!removed.meta.changes) throw new HTTPException(404)
}
