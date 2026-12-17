import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { experimental_readRawConfig } from 'wrangler'
import { deployFork, wrangler } from './fork.mjs'
import { tunnelBindings } from './tunnels.mjs'

const target = process.argv[2]
if (!['fork', 'hosted', 'preview'].includes(target)) throw Error('Choose a deployment target.')
const preview = target === 'preview'
const fork = target === 'fork'
const dry = process.argv.includes('--dry-run')
if (!preview && !dry && process.env.WORKERS_CI_BRANCH && process.env.WORKERS_CI_BRANCH !== 'main')
  throw Error('Only main can deploy to production. Disable non-production builds on personal forks.')
const config = fork ? 'wrangler.fork.toml' : 'wrangler.toml'
const bindings = tunnelBindings(process.env, preview)
const file = `.network-${randomUUID()}.toml`
function run(...args) {
  execFileSync('wrangler', [...args, '--config', file], { stdio: 'inherit' })
}
try {
  writeFileSync(file, readFileSync(config, 'utf8') + bindings, { flag: 'wx' })
  if (dry) run(preview ? 'preview' : 'deploy', '--dry-run')
  else if (fork) {
    const { rawConfig } = experimental_readRawConfig({ config: file })
    deployFork({ name: rawConfig.name, database: rawConfig.d1_databases[0].database_name, run, query: (args) => wrangler([...args, '--config', file]) })
  } else {
    run('d1', 'migrations', 'apply', 'DB', '--remote', ...(preview ? ['--preview'] : []))
    run(preview ? 'preview' : 'deploy')
  }
  if (!preview && !dry && (process.env.TRACKER_PRODUCTION_URL || !fork)) {
    execFileSync(process.execPath, ['scripts/sync/github.mjs', 'live'], {
      stdio: 'inherit',
      env: { ...process.env, NABMUX_CONFIG: config, PRODUCTION: process.env.TRACKER_PRODUCTION_URL ?? '' },
    })
  }
} finally {
  rmSync(file, { force: true })
}
