import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'

const preview = process.argv[2] === 'preview'
const name = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/).refine(name => name !== 'direct')
const tunnels = z.record(name, z.uuid()).parse(JSON.parse(process.env[preview ? 'PREVIEW_MUSIC_TUNNELS' : 'MUSIC_TUNNELS'] ?? '{}'))
const bindings = Object.entries(tunnels).map(([alias, id]) => [
  '',
  preview ? '[[previews.vpc_networks]]' : '[[vpc_networks]]',
  `binding = "EXIT_${alias.toUpperCase()}"`,
  `tunnel_id = "${id}"`,
  ''
].join('\n'))
const file = `.network-${randomUUID()}.toml`
function run(...args) {
  execFileSync('wrangler', args, {stdio:'inherit'})
}
try {
  writeFileSync(file,readFileSync('wrangler.toml','utf8')+bindings.join('\n'),{flag:'wx'})
  if (!process.argv.includes('--dry-run')) run('d1','migrations','apply','airindex','--remote',...(preview?['--preview']:[]))
  run(preview?'preview':'deploy','--config',file,...(process.argv.includes('--dry-run')?['--dry-run']:[]))
} finally {
  rmSync(file,{force:true})
}
