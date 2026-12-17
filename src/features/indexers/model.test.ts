import { expect, test } from 'vitest'
import { accountFrom, complete, credentialFields } from './model'

test('[spec: indexers/credentials] ask for each named credential and build the account from it', () => {
  const fields = credentialFields(['clientId'])
  expect(fields).toEqual([{ key: 'clientId', label: 'Client ID', secret: false, optional: false }])
  expect(complete(fields, {})).toBe(false)
  expect(accountFrom(fields, { clientId: '  abc ' })).toEqual({ clientId: 'abc' })
  expect(credentialFields(['token'])[0]).toMatchObject({ label: 'Token', secret: true })
  const form = { auth: 'form' as const, fields: ['username', 'password', '2facode'] }
  expect(credentialFields(form.fields).map((f) => [f.key, f.optional])).toEqual([
    ['username', false],
    ['password', false],
    ['2facode', true],
  ])
  expect(complete(credentialFields(form.fields), { username: 'u', password: 'p' })).toBe(true)
  expect(credentialFields(['cookie'])).toEqual([])
  expect(accountFrom(credentialFields(form.fields), { username: 'u', password: 'p', '2facode': ' ' })).toEqual({
    username: 'u',
    password: 'p',
  })
})
