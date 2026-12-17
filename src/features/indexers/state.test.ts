import { expect, test } from 'vitest'
import { readIndexersState } from './state'

test('[spec: definitions/facts] the add view, its category and its search survive a reload', () => {
  const read = (query: string) => readIndexersState(new URLSearchParams(query))
  expect(read('add=private&cat=Audio&find=flac').add).toEqual({ kind: 'private', category: 'Audio', query: 'flac' })
  expect(read('add=music&cat=Comics').add).toEqual({ kind: 'music', category: '', query: '' })
  expect(read('add=other').add).toBeNull()
  expect(read('kind=public&q=x').add).toBeNull()
})
