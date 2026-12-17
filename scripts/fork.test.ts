import { existsSync, readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import { experimental_readRawConfig } from 'wrangler'
import { deploy, previewConfig, targetConfig } from './fork.mjs'

const target = { name: 'nabmux', database: 'nabmux' }

test('[spec: fork/deploy] first deploy provisions a private installation, upgrades reuse its secrets', () => {
  const { rawConfig } = experimental_readRawConfig({ config: 'wrangler.toml' })
  expect(rawConfig.name).toBe(target.name)
  expect(rawConfig.d1_databases).toEqual([{ binding: 'DB', database_name: target.database, migrations_dir: 'migrations' }])
  expect(rawConfig.routes).toBeUndefined()
  expect(rawConfig.vars).toBeUndefined()
  expect(rawConfig.keep_vars).toBe(true)
  expect(rawConfig.workers_dev).not.toBe(false)
  const query = vi.fn().mockReturnValueOnce([]).mockImplementationOnce(() => {
    throw Error('Worker "nabmux" not found.')
  }).mockReturnValueOnce([{ success: true, results: [{ used: 0 }] }])
  const run = vi.fn((...args: string[]) => {
    if (args[1] === '--secrets-file')
      expect(JSON.parse(readFileSync(args[2], 'utf8')).MASTER_KEY).toMatch(/^[a-f0-9]{64}$/)
  })
  deploy({ ...target, query, run })
  expect(run.mock.calls).toEqual([
    ['d1', 'create', 'nabmux', '--no-update-config'],
    ['d1', 'migrations', 'apply', 'DB', '--remote'],
    ['deploy', '--secrets-file', expect.any(String)],
  ])
  expect(existsSync(run.mock.calls[2][2])).toBe(false)
  run.mockClear()
  query.mockReturnValueOnce([{ name: 'nabmux' }]).mockReturnValueOnce([{ name: 'MASTER_KEY' }])
  deploy({ ...target, query, run })
  expect(run.mock.calls).toEqual([['d1', 'migrations', 'apply', 'DB', '--remote'], ['deploy']])
})

test('[spec: fork/deploy] a failed secrets lookup or a missing key on a used database stops publication', () => {
  const run = vi.fn()
  const query = vi.fn().mockReturnValueOnce([{ name: 'nabmux' }]).mockImplementationOnce(() => {
    throw Error('unauthorized')
  })
  expect(() => deploy({ ...target, query, run })).toThrow('unauthorized')
  query.mockReturnValueOnce([{ name: 'nabmux' }]).mockReturnValueOnce([]).mockReturnValueOnce([{ success: true, results: [{ used: 1 }] }])
  expect(() => deploy({ ...target, query, run })).toThrow('Restore')
  expect(run.mock.calls.every(([command]) => command === 'd1')).toBe(true)
})

test('[spec: fork/deploy] the connected Worker and its database move together and previews stay isolated', () => {
  const config = targetConfig(readFileSync('wrangler.toml', 'utf8'), 'custom')
  expect(config).toContain('name = "custom"')
  expect(config).toContain('database_name = "custom"')
  expect(config).not.toContain('database_id')
  const production = { name: 'custom', uuid: 'prod' }
  expect(() => previewConfig(config, 'custom', [production])).toThrow('separate')
  const preview = previewConfig(config, 'custom', [production, { name: 'custom-preview', uuid: 'preview' }])
  expect(preview).toContain('[[d1_databases]]\npreview_database_id = "preview"')
  expect(preview).toContain('\ndatabase_id = "preview"')
  expect(preview).not.toContain('"prod"')
})
