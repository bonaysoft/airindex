import { existsSync, readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import { experimental_readRawConfig } from 'wrangler'
import { deployFork } from './fork.mjs'

const target = { name: 'nabmux', database: 'nabmux' }

test('[spec: fork/deploy] first deploy provisions a private installation, upgrades reuse its secrets', () => {
  const { rawConfig } = experimental_readRawConfig({ config: 'wrangler.fork.toml' })
  expect(rawConfig.name).toBe(target.name)
  expect(rawConfig.d1_databases).toEqual([{ binding: 'DB', database_name: target.database, migrations_dir: 'migrations' }])
  expect(rawConfig.routes).toBeUndefined()
  expect(rawConfig.vars).toBeUndefined()
  expect(rawConfig.workers_dev).toBe(true)
  const query = vi.fn().mockReturnValueOnce([]).mockImplementationOnce(() => {
    throw Error('Worker "nabmux" not found.')
  }).mockReturnValueOnce([{ success: true, results: [{ used: 0 }] }])
  const run = vi.fn((...args: string[]) => {
    if (args[1] === '--secrets-file')
      expect(JSON.parse(readFileSync(args[2], 'utf8')).MASTER_KEY).toMatch(/^[a-f0-9]{64}$/)
  })
  deployFork({ ...target, query, run })
  expect(run.mock.calls).toEqual([
    ['d1', 'create', 'nabmux', '--no-update-config'],
    ['d1', 'migrations', 'apply', 'DB', '--remote'],
    ['deploy', '--secrets-file', expect.any(String)],
  ])
  expect(existsSync(run.mock.calls[2][2])).toBe(false)
  run.mockClear()
  query.mockReturnValueOnce([{ name: 'nabmux' }]).mockReturnValueOnce([{ name: 'MASTER_KEY' }])
  deployFork({ ...target, query, run })
  expect(run.mock.calls).toEqual([['d1', 'migrations', 'apply', 'DB', '--remote'], ['deploy']])
})

test('[spec: fork/deploy] a failed secrets lookup or a missing key on a used database stops publication', () => {
  const run = vi.fn()
  const query = vi.fn().mockReturnValueOnce([{ name: 'nabmux' }]).mockImplementationOnce(() => {
    throw Error('unauthorized')
  })
  expect(() => deployFork({ ...target, query, run })).toThrow('unauthorized')
  query.mockReturnValueOnce([{ name: 'nabmux' }]).mockReturnValueOnce([]).mockReturnValueOnce([{ success: true, results: [{ used: 1 }] }])
  expect(() => deployFork({ ...target, query, run })).toThrow('Restore')
  expect(run.mock.calls.every(([command]) => command === 'd1')).toBe(true)
})

test('[spec: fork/deploy] a different Workers Builds target cannot deploy against the configured secrets', () => {
  const run = vi.fn()
  const query = vi.fn()
  expect(() => deployFork({ ...target, workerName: 'wrong', query, run })).toThrow('Set the Worker name')
  expect(query).not.toHaveBeenCalled()
  expect(run).not.toHaveBeenCalled()
})
