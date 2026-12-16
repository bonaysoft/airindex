import { expect, test } from 'vitest'
import { attachment } from './attachment'

const rfc6266QuotedAndExtValue =
  /^attachment; filename="((?:[\x20\x21\x23-\x5b\x5d-\x7e])*)"; filename\*=UTF-8''((?:%[0-9A-F]{2}|[A-Za-z0-9!#$&+\-.^_`|~])+)$/

test.each([
  '爱现在的我 (国).flac',
  "Don't Stop (Live)*.mp3",
  'Wow!.flac',
  'Song & <test>.mp3',
  'a "quoted" \\ name 100%.flac',
])('[spec: music/retrieve] %s is saved under its exact title', (name) => {
  const match = rfc6266QuotedAndExtValue.exec(attachment(name))
  expect(match).not.toBeNull()
  expect(decodeURIComponent(match![2])).toBe(name)
})

test('[spec: music/retrieve] an ASCII title keeps its name in the fallback', () => {
  expect(rfc6266QuotedAndExtValue.exec(attachment('Plain Song.mp3'))?.[1]).toBe('Plain Song.mp3')
  expect(rfc6266QuotedAndExtValue.exec(attachment('爱 (国).flac'))?.[1]).toBe('_ (_).flac')
})
