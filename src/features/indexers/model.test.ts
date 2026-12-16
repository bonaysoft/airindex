import { expect, test } from 'vitest'
import { accountFrom, complete, credentialFields, signInFields } from './model'

test('[spec: indexers/credentials] ask for each named credential and build the account from it', () => {
  const fields = credentialFields(['clientId'])
  expect(fields).toEqual([{ key: 'clientId', label: 'Client ID', secret: false, optional: false, long: false }])
  expect(complete(fields, {})).toBe(false)
  expect(accountFrom(fields, { clientId: '  abc ' })).toEqual({ clientId: 'abc' })
  expect(credentialFields(['token'])[0]).toMatchObject({ label: 'Token', secret: true })
  const form = { auth: 'form' as const, fields: ['username', 'password', '2facode'] }
  expect(signInFields(form, false).map((f) => [f.key, f.optional])).toEqual([
    ['username', false],
    ['password', false],
    ['2facode', true],
  ])
  expect(complete(signInFields(form, false), { username: 'u', password: 'p' })).toBe(true)
  expect(signInFields({ ...form, fields: [...form.fields, 'passkey'] }, true).map((f) => f.key)).toEqual([
    'cookie',
    'passkey',
  ])
  expect(accountFrom(signInFields(form, false), { username: 'u', password: 'p', '2facode': ' ' })).toEqual({
    username: 'u',
    password: 'p',
  })
})
