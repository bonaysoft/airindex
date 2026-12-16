import { expect, test } from 'vitest'
import { identity } from './identity'

test('[spec: identity/distinct] distinguish equal track numbers', () => {
  expect(identity('netease', '42')).not.toBe(identity('kuwo', '42'))
})
