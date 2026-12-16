import { isIP } from 'node:net'
import { z } from 'zod'

const groups = ['Console', 'Movies', 'Audio', 'PC', 'TV', 'XXX', 'Books', 'Other']
const upstream = z.strictObject({
  id: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .max(64),
  url: z.string().max(2048),
  route: z.literal('local').optional(),
  categories: z
    .array(z.number().int().min(1000).max(8999))
    .nonempty()
    .default(groups.map((_, i) => (i + 1) * 1000)),
})

function endpoint({ url, route }) {
  const ref = URL.parse(url)
  if (!ref || ref.href !== url || ref.username || ref.password || /[?#]/.test(url)) return
  const { hostname, pathname, protocol, port } = ref
  if (
    !/^(?:\/[\w-]+)*\/(?:[1-9]\d*|api\/v2\.0\/indexers\/(?!all\/)[a-z0-9_-]+\/results\/torznab)\/api\/?$/.test(pathname)
  )
    return
  if (!hostname.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))) return
  if (/(^|\.)(localhost|metadata|metadata-service|instance-data|i2p|onion)(\.|$)/.test(hostname)) return
  const internal = !hostname.includes('.') || /\.(local|internal|lan|home|localhost|localdomain)$/.test(hostname)
  if (route === 'local')
    return (
      protocol === 'http:' &&
      (internal || (/^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(hostname) && isIP(hostname) === 4))
    )
  return protocol === 'https:' && !internal && !port && !isIP(hostname)
}

export function upstreamRules(raw) {
  if (raw === undefined || raw === '') return {}
  try {
    const rules = {}
    for (const entry of z.array(upstream).parse(JSON.parse(raw))) {
      const { id, url, route, categories } = entry
      const key = 'bt:Torznab:0:' + id
      if (rules[key] || !endpoint(entry)) throw Error()
      rules[key] = {
        id: 'upstream-' + id,
        upstream: true,
        base: url,
        route,
        fields: ['apikey'],
        login: { method: 'get', path: url, inputs: { t: 'caps', apikey: '{{ .Config.apikey }}' }, error: [] },
        encoding: 'utf-8',
        vars: {},
        categories: [...new Set(categories)].map((code) => ({
          id: String(code),
          code,
          cat: code % 1000 ? String(code) : groups[code / 1000 - 1],
        })),
        search: {
          paths: [{ path: url, response: { type: 'xml' } }],
          rows: { selector: 'item' },
          inputs: {},
          fields: {},
          keywordsfilters: [],
        },
      }
    }
    return rules
  } catch {
    throw Error('Invalid TRACKER_UPSTREAMS')
  }
}
