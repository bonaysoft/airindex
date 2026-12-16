import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { admin, auth, bridge, client, digest, type Env, random } from './auth'
import { MusicResourceUnavailableError } from './providers'
import { connect, login, loginBody, session, sources } from './sources'
import { download, find, index, resolve, track } from './tracks'

const app = new Hono<Env>()
app.onError((e, c) => {
  if (e instanceof MusicResourceUnavailableError)
    return c.json({ error: 'Track unavailable', availability: e.availability }, 409)
  const status = e instanceof HTTPException ? e.status : e instanceof z.ZodError || e instanceof SyntaxError ? 400 : 502
  return c.json(
    {
      error:
        (
          {
            400: '请求参数有误',
            401: '请先登录或检查访问密钥',
            403: '无权访问',
            404: '未找到音乐源',
            409: '账号验证失败，请重新登录',
            410: '链接已失效',
          } as Record<number, string>
        )[status] ?? '音乐服务暂时无法响应',
    },
    status,
  )
})
app.use('*', bodyLimit({ maxSize: 256 * 1024 }))
app.use('*', async (c, next) => {
  const path = c.req.path
  c.header('Cache-Control', 'private, no-store')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('X-Content-Type-Options', 'nosniff')
  if (path.startsWith('/admin/') || path === '/auth/logout') {
    if (c.req.method !== 'GET' && c.req.header('Origin') !== new URL(c.req.url).origin) throw new HTTPException(403)
    if (path.startsWith('/admin/')) await admin(c)
  } else if (path.startsWith('/v1/') || path === '/api') await client(c)
  await next()
})
app.get('/health', (c) => c.json({ ok: true }))
app.route('/auth', auth)
app.get('/admin/me', (c) => c.json({ name: c.get('name'), endpoint: new URL('/api', c.req.url).href }))
app.get('/admin/keys', async (c) =>
  c.json({
    keys: (
      await c.env.DB.prepare(
        `SELECT id,strftime('%Y-%m-%dT%H:%M:%fZ',created_at/1000.0,'unixepoch') AS createdAt FROM client_keys ORDER BY created_at DESC`,
      ).all()
    ).results,
  }),
)
app.post('/admin/keys', async (c) => {
  const key = random()
  await c.env.DB.prepare('INSERT INTO client_keys(id,digest,created_at,updated_at) VALUES(?,?,?,?)')
    .bind(key.slice(0, 10), await digest(key), Date.now(), Date.now())
    .run()
  return c.json({ key })
})
app.delete('/admin/keys/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM client_keys WHERE id=?').bind(c.req.param('id')).run()
  return c.json({ ok: true })
})
app.get('/admin/sources', async (c) => c.json({ sources: await sources(c) }))
app.get('/admin/search', async (c) => c.json({ items: await find(c) }))
app.delete('/admin/sources/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM sources WHERE id=?').bind(c.req.param('id')).run()
  return c.json({ ok: true })
})
app.post('/admin/sources/:id/import', async (c) =>
  c.json({ account: await connect(c, c.req.param('id'), (await c.req.json()).account) }),
)
app.post('/admin/sources/:id/auth', async (c) =>
  c.json(await login(c, c.req.param('id'), loginBody.parse(await c.req.json()))),
)
app.post('/admin/sources/:id/poll', async (c) =>
  c.json(await login(c, c.req.param('id'), loginBody.required({ state: true }).parse(await c.req.json()))),
)
app.get('/api', index)
app.get('/dl/:token', download)
app.get('/v1/sources', async (c) => c.json({ sources: await sources(c) }))
app.get('/v1/search', async (c) => c.json({ items: await find(c) }))
const ids = z.array(z.string().min(1).max(128)).max(500)
const field = z.string().trim().min(1).max(512)
app.post('/v1/:id/:op', async (c) => {
  const { id, op } = c.req.param()
  const body = await c.req.json()
  if (op === 'import' || op === 'auth') {
    if (!(await bridge(c))) throw new HTTPException(403)
    if (op === 'auth') return c.json(await login(c, id, loginBody.parse(body)))
    const profile = await connect(c, id, body.account, true, z.string().nullish().parse(body.proxy))
    return c.json({ account: profile })
  }
  if (op === 'resolve') return c.json(await resolve(c, id, track.parse(body)))
  const { provider } = await session(c, id)
  switch (op) {
    case 'account':
      return c.json(await provider.account())
    case 'membership':
      return c.json((await provider.membershipExpired?.()) ?? false)
    case 'profiles':
      return c.json(await provider.findProfile(field.parse(body.input)))
    case 'playlists':
      return c.json(await provider.listPlaylists(field.parse(body.profileId)))
    case 'tracks':
      return c.json(await provider.listTracks(field.parse(body.playlistId)))
    case 'releases':
      return c.json(await provider.getReleases(ids.parse(body.releaseIds)))
    case 'availability': {
      const check = await provider.checkTrackAvailability(ids.parse(body.trackIds))
      return c.json({ ...check, results: Object.fromEntries(check.results) })
    }
    default:
      throw new HTTPException(404)
  }
})
export default app
