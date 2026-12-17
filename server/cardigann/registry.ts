import rules from '../../artifacts/rules.json'
import { source } from '../../shared/catalog'
import type { C } from '../auth'
import { allowedTrackerExits } from '../network'
import type { Rule } from './rules'

const prefixes = source.options.map((repo) => 'bt:' + repo.split('/')[0] + ':')
const compiled = Object.entries(rules) as unknown as [string, Rule][]
const platforms = new Map(compiled.filter(([id]) => prefixes.some((prefix) => id.startsWith(prefix))))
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
const routed = [...platforms].filter(([, rule]) => rule.route)
export function trackerRoutes(c: C) {
  return Object.fromEntries(routed.map(([id, rule]) => [id, allowedTrackerExits(c, rule.id)]))
}
