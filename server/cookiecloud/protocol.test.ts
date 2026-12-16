import CryptoJS from 'crypto-js'
import { describe, expect, test } from 'vitest'
import { cookieReader } from '../cookies'
import { decrypt } from './protocol'

function encryptLikeExtension(uuid: string, password: string, data: unknown, type = 'legacy') {
  const key = CryptoJS.MD5(`${uuid}-${password}`).toString().substring(0, 16)
  const text = JSON.stringify(data)
  if (type === 'legacy') return CryptoJS.AES.encrypt(text, key).toString()
  return CryptoJS.AES.encrypt(text, CryptoJS.enc.Utf8.parse(key), {
    iv: CryptoJS.enc.Hex.parse('00000000000000000000000000000000'),
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  }).toString()
}

describe('[spec: cookiecloud/server] the extension payload', () => {
  const data = { cookie_data: { 'example.org': [{ name: 'a', value: '中文', domain: '.example.org' }] } }
  test.each(['legacy', 'aes-128-cbc-fixed'] as const)('decrypts the %s format', async (type) => {
    expect(await decrypt('uuid-1', 'secret', encryptLikeExtension('uuid-1', 'secret', data, type), type)).toEqual(data)
  })
  test('rejects a wrong password', async () => {
    await expect(decrypt('uuid-1', 'other', encryptLikeExtension('uuid-1', 'secret', data), 'legacy')).rejects.toThrow()
  })
})

describe('[spec: cookiecloud/auto-enable] reading a signed-in site', () => {
  const now = Date.parse('2026-12-16T00:00:00Z')
  const read = cookieReader(
    [
      { name: 'sid', value: 'parent', domain: '.example.org', path: '/', hostOnly: false },
      { name: 'sid', value: 'child', domain: '.www.example.org', path: '/', hostOnly: false },
      { name: 'host', value: 'only', domain: 'example.org', path: '/', hostOnly: true },
      { name: 'deep', value: 'path', domain: '.example.org', path: '/forum' },
      { name: 'old', value: 'gone', domain: '.example.org', expirationDate: now / 1000 - 1 },
      { name: 'other', value: 'site', domain: '.example.com' },
    ],
    now,
  )
  test('keeps root cookies that apply to the host and prefers the closest domain', () => {
    expect(read('www.example.org')).toEqual({ sid: 'child' })
    expect(read('example.org')).toEqual({ sid: 'parent', host: 'only' })
    expect(read('api.example.org')).toEqual({ sid: 'parent' })
  })
})
