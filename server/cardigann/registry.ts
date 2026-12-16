import rules from '../../artifacts/rules.json'
import type { C } from '../auth'
import { allowedTrackerExits } from '../network'
import type { Rule } from './rules'

const platforms = new Map<string, Rule>(Object.entries(rules) as unknown as [string, Rule][])
export function sites() {
  return [...platforms]
}
export function lookupSite(id: string) {
  return platforms.get(id)
}
export function site(id: string) {
  const rule = lookupSite(id)
  if (!rule) throw Error('Unknown tracker')
  return rule
}
export function directOnly(platform: string) {
  const rule = lookupSite(platform)
  return platform.startsWith('bt:') && !rule?.login && !rule?.route
}
const special = [...platforms].filter(([, rule]) => rule.route || rule.upstream)
export function trackerDirectory(c: C) {
  const routes: Record<string, string[]> = {}
  const upstreams = []
  for (const [id, rule] of special) {
    if (rule.route) routes[id] = allowedTrackerExits(c, rule.id)
    if (rule.upstream)
      upstreams.push({
        id,
        name: 'Torznab · ' + id.split(':').at(-1),
        type: 'site',
        auth: 'get',
        fields: rule.fields,
        required: true,
        qr: false,
        importable: false,
        qualities: [],
        route: rule.route,
        allowedExits: routes[id],
      })
  }
  return { routes, upstreams }
}
