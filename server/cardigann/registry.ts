import rules from '../../artifacts/rules.json'
import { source } from '../../shared/catalog'
import type { C } from '../auth'
import { tunnelExits } from '../network'
import { nativeRules } from '../native'
import type { Rule } from './rules'

const prefixes = source.options.map((repo) => 'bt:' + repo.split('/')[0] + ':')
const compiled = Object.entries(rules) as unknown as [string, Rule][]
const platforms = new Map(compiled.filter(([id]) => prefixes.some((prefix) => id.startsWith(prefix))))
const labels = new Map<number, string>()
for (const [, rule] of compiled) for (const { code, cat } of rule.categories ?? []) labels.set(code, cat)
for (const [id, rule] of nativeRules) {
  for (const category of rule.categories) category.cat = labels.get(category.code) ?? category.cat
  platforms.set(id, rule)
}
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
  const tunnels = tunnelExits(c)
  return Object.fromEntries(routed.map(([id]) => [id, tunnels]))
}
