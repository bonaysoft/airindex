import {execFileSync} from 'node:child_process'
const preview = process.argv[2] === 'preview'
function run(...args) {
 execFileSync('wrangler', args, {stdio:'inherit'})
}
run('d1','migrations','apply','airindex','--remote',...(preview?['--preview']:[]))
run(preview?'preview':'deploy')
