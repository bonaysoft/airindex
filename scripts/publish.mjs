import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { experimental_readRawConfig } from 'wrangler'
import { deploy, previewConfig, targetConfig, wrangler } from './fork.mjs'
import { tunnelBindings } from './tunnels.mjs'

const preview = process.argv[2] === 'preview'
const dry = process.argv.includes('--dry-run')
if (!preview && !dry && process.env.WORKERS_CI_BRANCH && process.env.WORKERS_CI_BRANCH !== 'main')
  throw Error('Only main can deploy to production.')
const config = targetConfig(readFileSync('wrangler.toml', 'utf8'), process.env.WRANGLER_CI_OVERRIDE_NAME)
const bindings = tunnelBindings(process.env, preview)
const file = `.network-${randomUUID()}.toml`
function run(...args) {
  execFileSync('wrangler', [...args, '--config', file], { stdio: 'inherit' })
}
const query = (args) => wrangler([...args, '--config', file])
try {
  writeFileSync(file, config + bindings, { flag: 'wx' })
  const { rawConfig } = experimental_readRawConfig({ config: file })
  const name = rawConfig.name
  if (dry) run(preview ? 'preview' : 'deploy', '--dry-run')
  else if (preview) {
    const isolated = previewConfig(config, name, query(['d1', 'list', '--json']))
    writeFileSync(file, isolated + bindings)
    run('d1', 'migrations', 'apply', name + '-preview', '--remote')
    run('preview')
  } else {
    deploy({ name, database: rawConfig.d1_databases[0].database_name, run, query })
    if (process.env.TRACKER_PRODUCTION_URL)
      execFileSync(process.execPath, ['scripts/sync/github.mjs', 'live'], {
        stdio: 'inherit',
        env: { ...process.env, PRODUCTION: process.env.TRACKER_PRODUCTION_URL },
      })
  }
} finally {
  rmSync(file, { force: true })
}
