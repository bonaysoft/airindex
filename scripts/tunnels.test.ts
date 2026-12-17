import { expect, test } from 'vitest'
import { tunnelBindings } from './tunnels.mjs'

test('[spec: music/egress] production can retain an existing tunnel without authorizing new networks', () => {
  const env = { MUSIC_TUNNELS: JSON.stringify({ home: 'inherit', office: '550e8400-e29b-41d4-a716-446655440000' }) }
  const bindings = tunnelBindings(env, false)
  expect(bindings).toContain('[[unsafe.bindings]]\nname = "EXIT_HOME"\ntype = "inherit"')
  expect(bindings).toContain('[[vpc_networks]]\nbinding = "EXIT_OFFICE"')
  expect(tunnelBindings(env, true)).toBe('')
  expect(() => tunnelBindings({ PREVIEW_MUSIC_TUNNELS: env.MUSIC_TUNNELS }, true)).toThrow()
  expect(() => tunnelBindings({ MUSIC_TUNNELS: '{"direct":"inherit"}' }, false)).toThrow()
  expect(() => tunnelBindings({ MUSIC_TUNNELS: '{"home":"not-a-tunnel"}' }, false)).toThrow()
})

test('[spec: cardigann/routes] deployment scopes site aliases to explicitly bound networks per environment', () => {
  const tunnels = JSON.stringify({ home: '550e8400-e29b-41d4-a716-446655440000' })
  const env = { MUSIC_TUNNELS: tunnels, TRACKER_ROUTES: '{"bitmagnet":["home"]}' }
  expect(tunnelBindings({}, false)).toBe('\n[vars.TRACKER_ROUTES]\n')
  expect(tunnelBindings(env, false)).toContain('[vars.TRACKER_ROUTES]\n"bitmagnet" = ["home"]')
  expect(tunnelBindings(env, true)).toBe('')
  expect(
    tunnelBindings({ PREVIEW_MUSIC_TUNNELS: tunnels, PREVIEW_TRACKER_ROUTES: env.TRACKER_ROUTES }, true),
  ).toContain('[previews.vars.TRACKER_ROUTES]')
  for (const value of [
    'bad',
    '{"site":["direct"]}',
    '{"site":["unknown"]}',
    '{"site":["home",1]}',
    '{"site\\n":["home"]}',
  ])
    expect(() => tunnelBindings({ ...env, TRACKER_ROUTES: value }, false)).toThrow()
})
