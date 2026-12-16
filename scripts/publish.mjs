import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tunnelBindings } from './tunnels.mjs'

const preview = process.argv[2] === 'preview'
const bindings = tunnelBindings(process.env, preview)
const file = `.network-${randomUUID()}.toml`
function run(...args) {
  execFileSync('wrangler', args, { stdio: 'inherit' })
}
try {
  writeFileSync(file, readFileSync('wrangler.toml', 'utf8') + bindings, { flag: 'wx' })
  if (!process.argv.includes('--dry-run'))
    run('d1', 'migrations', 'apply', 'airindex', '--remote', ...(preview ? ['--preview'] : []))
  run(preview ? 'preview' : 'deploy', '--config', file, ...(process.argv.includes('--dry-run') ? ['--dry-run'] : []))
} finally {
  rmSync(file, { force: true })
}
