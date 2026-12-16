import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { catalog } from '../shared/catalog'

test('[spec: delivery/catalog] reconcile the pinned releases with the configurable directory', () => {
  const { releases, sites } = catalog.parse(JSON.parse(readFileSync('artifacts/cardigann.json', 'utf8')))
  expect(sites).toHaveLength(594)
  const files = sites.flat()
  expect(files).toHaveLength(1179)
  const report = readFileSync('spec/delivery.md', 'utf8')
  for (const release of releases) {
    const parsed = files.filter((file) => file.source === release.source)
    const compatible = parsed.filter((file) => file.reason === 'supported')
    const unique = new Set(compatible.map((file) => file.id))
    const pin = [release.source, '`' + release.revision.slice(0, 12) + '`'].join(' ')
    const row = [pin, release.total, parsed.length, compatible.length, unique.size]
    expect(report).toContain('| ' + row.join(' | ') + ' |')
    expect(parsed).toHaveLength(release.total)
    expect(parsed.every((file) => file.revision === release.revision)).toBe(true)
    for (const [reason, count] of Object.entries({ ...release.incompatible, supported: release.supported })) {
      expect(parsed.filter((file) => file.reason === reason)).toHaveLength(count)
    }
  }
  const supported = files.filter((file) => file.reason === 'supported')
  expect(supported).toHaveLength(142)
  for (const [access, count] of Object.entries({ public: 71, private: 3, 'semi-private': 0 })) {
    expect(new Set(supported.filter((file) => file.access === access).map((file) => file.id)).size).toBe(count)
  }
})
