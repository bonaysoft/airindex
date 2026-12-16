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
  expect(supported).toHaveLength(1120)
  for (const [access, count] of Object.entries({ public: 81, private: 430, 'semi-private': 53 })) {
    expect(new Set(supported.filter((file) => file.access === access).map((file) => file.id)).size).toBe(count)
  }
})

test('[spec: cardigann/inventory] only compiled definitions have an executable entry',()=>{
 const {sites}=catalog.parse(JSON.parse(readFileSync('artifacts/cardigann.json','utf8')))
 const rules=JSON.parse(readFileSync('artifacts/rules.json','utf8'))
 for(const v of sites.flat()){
   const rule=rules[['bt',v.source.split('/')[0],v.version,v.id].join(':')]
   if(v.reason!=='supported'){
     expect(v.diagnostic).toBeTruthy()
     expect(rule).toBeUndefined()
     continue
   }
   expect(rule.base).toMatch(/^https:\/\//)
   expect(rule.login?.method).toBe(v.auth)
   expect(rule.fields).toEqual(v.fields??[])
   if(v.access!=='public')expect(rule.fields.length).toBeGreaterThan(0)
   expect(rule.download?.before?.method??'get').toBe('get')
 }
 expect(sites.filter(group=>group.some(v=>v.reason==='supported'))).toHaveLength(564)
})
