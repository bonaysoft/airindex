import { type Browser, launch } from '@cloudflare/puppeteer'
import type { C } from './auth'

const allowedDomains = [
  'pan.xunlei.com',
  'static-pan.xunlei.com',
  'api-pan.xunlei.com',
  'xluser-ssl.xunlei.com',
  'xluser2-ssl.xunlei.com',
  'xluser3-ssl.xunlei.com',
  'static.xbase.cloud',
]
export type ReadXunlei = (code: string, pwd: string, signal: AbortSignal) => Promise<unknown>

export function xunleiSessions(c: C) {
  const sessions = new Map<string, Promise<Browser>>()
  async function open(exit: string) {
    const endpoint = c.env.BROWSER
    if (!endpoint) throw Error('Missing browser binding')
    const tunnel =
      exit === 'direct'
        ? undefined
        : ((c.env as Record<string, unknown>)['EXIT_' + exit.toUpperCase()] as Fetcher | undefined)
    if (exit !== 'direct' && !tunnel) throw Error('Missing exit')
    return launch(endpoint, {
      guardrails: { allowedDomains },
      ...(tunnel ? { outboundByHost: Object.fromEntries(allowedDomains.map((host) => [host, tunnel])) } : {}),
    })
  }
  function reader(exit: string): ReadXunlei {
    return async (code, pwd, signal) => {
      if (!/^[\w-]{3,128}$/.test(code)) return null
      const session = sessions.get(exit) ?? open(exit)
      sessions.set(exit, session)
      const browser = await session
      signal.throwIfAborted()
      const context = await browser.createBrowserContext()
      try {
        const page = await context.newPage()
        const url = new URL('/s/' + code, 'https://pan.xunlei.com')
        if (pwd) url.searchParams.set('pwd', pwd)
        await page.setRequestInterception(true)
        page.on('request', (req) => {
          const dest = new URL(req.url())
          const allowed =
            dest.protocol === 'https:' &&
            allowedDomains.includes(dest.host) &&
            !['image', 'font', 'media'].includes(req.resourceType())
          void (allowed ? req.continue() : req.abort()).catch(() => {})
        })
        const [response] = await Promise.all([
          page.waitForResponse(
            (resp) => {
              const api = new URL(resp.url())
              return (
                api.origin === 'https://api-pan.xunlei.com' &&
                api.pathname === '/drive/v1/share' &&
                resp.request().method() === 'GET' &&
                api.searchParams.get('share_id') === code
              )
            },
            { signal },
          ),
          page.goto(url.href, { waitUntil: 'domcontentloaded', signal }),
        ])
        if (!response.ok() || signal.aborted) return null
        return await response.json()
      } finally {
        await context.close()
      }
    }
  }
  return {
    reader,
    async close() {
      await Promise.allSettled([...sessions.values()].map(async (session) => (await session).close()))
    },
  }
}
