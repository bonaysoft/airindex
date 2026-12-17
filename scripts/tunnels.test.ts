import { expect, test, vi } from 'vitest'
import { tunnelBindings } from './tunnels.mjs'

const version = { version_id: '550e8400-e29b-41d4-a716-446655440000' }

test('[spec: music/egress] upgrades inherit only exit networks from the deployed version', () => {
  const query = vi.fn().mockReturnValueOnce({ versions: [version] }).mockReturnValueOnce({
    resources: {
      bindings: [
        { type: 'vpc_network', name: 'EXIT_HOME' },
        { type: 'vpc_network', name: 'EXIT_WORK_2' },
        { type: 'vpc_network', name: 'EXIT_DIRECT' },
        { type: 'vpc_network', name: 'EXIT_bad' },
        { type: 'vpc_network', name: 'OTHER' },
        { type: 'service', name: 'EXIT_SERVICE' },
        { type: 'secret_text', name: 'MASTER_KEY' },
      ],
    },
  })
  expect(tunnelBindings(query)).toBe(
    '\n[[unsafe.bindings]]\nname = "EXIT_HOME"\ntype = "inherit"\n\n[[unsafe.bindings]]\nname = "EXIT_WORK_2"\ntype = "inherit"\n',
  )
  expect(query.mock.calls).toEqual([[['deployments', 'status', '--json']], [['versions', 'view', version.version_id, '--json']]])
})

test('[spec: fork/deploy] allow first deploy but stop on ambiguous or unreadable networks', () => {
  for (const message of ['[code: 10007]', 'The Worker nabmux has no deployments.'])
    expect(tunnelBindings(() => { throw Error(message) })).toBe('')
  expect(() => tunnelBindings(() => { throw Error('unauthorized') })).toThrow('unauthorized')
  expect(() => tunnelBindings(() => ({ versions: [version, version] }))).toThrow()
  expect(() => tunnelBindings(() => ({ versions: [version], resources: {} }))).toThrow()
  expect(tunnelBindings(() => ({ versions: [version], resources: { bindings: [] } }))).toBe('')
})
