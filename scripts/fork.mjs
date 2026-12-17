import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export function wrangler(args) {
  const result = spawnSync('wrangler', args, {
    encoding: 'utf8',
    env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(result.stderr + result.stdout)
  return JSON.parse(result.stdout)
}

export function targetConfig(config, workerName) {
  if (!workerName) return config
  if (!/^[a-z0-9-]+$/.test(workerName)) throw Error('Invalid Worker name')
  return config.replace(/^(name|database_name) = "[^"]+"/gm, `$1 = "${workerName}"`)
}

export function previewConfig(config, name, databases) {
  const preview = databases.find((db) => db.name === name + '-preview')
  if (!preview?.uuid || preview.uuid === databases.find((db) => db.name === name)?.uuid)
    throw Error(`Configure a separate ${name}-preview database before enabling preview builds.`)
  return config.replace('[[d1_databases]]', `[[d1_databases]]\npreview_database_id = "${preview.uuid}"`) + `
[[previews.d1_databases]]
binding = "DB"
database_name = "${preview.name}"
database_id = "${preview.uuid}"
migrations_dir = "migrations"
`
}

export function deploy({ name, database, run, query }) {
  if (!name || !database || name !== database) throw Error('Use the same name for the Worker and D1 database.')
  const databases = query(['d1', 'list', '--json'])
  if (!databases.some((db) => db.name === database)) run('d1', 'create', database, '--no-update-config')
  run('d1', 'migrations', 'apply', 'DB', '--remote')
  let secrets
  try {
    secrets = query(['secret', 'list', '--format', 'json'])
  } catch (error) {
    if (!/\[code: 10007\]|Worker "[^"]+" not found|does not exist on your account|script_not_found/.test(error.message))
      throw error
    secrets = []
  }
  if (secrets.some((item) => item.name === 'MASTER_KEY')) return run('deploy')
  const sql = 'SELECT EXISTS(SELECT 1 FROM indexers UNION ALL SELECT 1 FROM client_keys UNION ALL SELECT 1 FROM cookie_syncs) AS used'
  const [state] = query(['d1', 'execute', 'DB', '--remote', '--json', '--command', sql])
  if (!state?.success || state.results?.[0]?.used !== 0)
    throw Error('Cannot generate MASTER_KEY for an existing installation. Restore the original Worker secret.')
  const dir = mkdtempSync(join(tmpdir(), 'nabmux-'))
  try {
    const file = join(dir, 'secrets.json')
    writeFileSync(file, JSON.stringify({ MASTER_KEY: randomBytes(32).toString('hex') }), { mode: 0o600 })
    console.log('Creating MASTER_KEY. Set ADMIN_USERNAME and a sign-in method in Worker secrets to unlock the console.')
    run('deploy', '--secrets-file', file)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
