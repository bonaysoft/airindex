import { expect, test } from 'vitest'
import { chosen, preferred, requestLocale } from './locale'

test('[spec: language/english-by-default] English unless the browser prefers Chinese', () => {
  expect(preferred([])).toBe('en')
  expect(preferred(['fr-FR', 'de'])).toBe('en')
  expect(preferred(['zh-CN', 'en'])).toBe('zh')
  expect(preferred(['zh-TW'])).toBe('zh')
  expect(preferred(['en-US', 'zh-CN'])).toBe('en')
  expect(requestLocale(undefined, undefined)).toBe('en')
  expect(requestLocale(undefined, 'zh-CN,zh;q=0.9,en;q=0.8')).toBe('zh')
})

test('[spec: language/switch] a chosen language outranks the browser and ignores unknown values', () => {
  expect(chosen('session=1; locale=zh')).toBe('zh')
  expect(chosen('locale=fr')).toBeUndefined()
  expect(requestLocale('locale=en', 'zh-CN')).toBe('en')
  expect(requestLocale('locale=fr', 'zh-CN')).toBe('zh')
})
