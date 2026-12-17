import { execFileSync } from 'node:child_process'
import { appendFileSync, writeFileSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
const branch = 'automation/tracker-catalog'
const lock = 'trackers.lock.json'
const title = 'chore: sync upstream tracker definitions'
const marker = '<!-- tracker-catalog-sync -->'
const { GITHUB_REPOSITORY: repo, GITHUB_SHA: base, GH_TOKEN: token } = process.env

export function deployment(config, env) {
  const name = /^name\s*=\s*"([^"]+)"/m.exec(config)?.[1]
  const domain = /pattern\s*=\s*"([.a-zA-Z0-9-]+)"\s*,\s*custom_domain\s*=\s*true/.exec(config)?.[1]
  const origin = env.PRODUCTION || (domain && 'https://' + domain)
  const check = env.PREVIEW_CHECK || (name && 'Workers Builds: ' + name)
  if (!origin || !check || new URL(origin).protocol !== 'https:')
    throw Error('Configure TRACKER_PRODUCTION_URL and TRACKER_PREVIEW_CHECK')
  return { origin, check }
}
async function api(path, method = 'GET', body) {
  const res = await fetch('https://api.github.com/repos/' + repo + '/' + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      'User-Agent': 'tracker-catalog-sync',
    },
    body: body && JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  })
  if (!res.ok) throw Error(method + ' ' + path + ' HTTP ' + res.status + ' ' + (await res.json()).message)
  return res.json()
}
export function report(plan) {
  const list = (items) =>
    items.length ? items.map((id) => '`' + id.replace(/[^a-zA-Z0-9._:/ -]/g, '?').slice(0, 220) + '`').join(', ') : '—'
  return [
    marker,
    plan.review.length
      ? '**Manual review required. No automatic merge.**'
      : '**Eligible for automatic merge after verification.**',
    ...plan.lock.releases.map(
      (pin) => pin.source + ' @ ' + pin.revision + ' · ' + (pin.count ?? 'unverified') + ' definitions',
    ),
    ...['review', 'added', 'updated', 'removed'].map(
      (key) => key + ' (' + plan[key].length + ') ' + list(plan[key]).slice(0, 10500),
    ),
    'Source control, compatibility and deployment checks run in [Tracker sync](' +
      process.env.GITHUB_SERVER_URL +
      '/' +
      repo +
      '/actions/runs/' +
      process.env.GITHUB_RUN_ID +
      ').',
  ].join('\n\n')
}
function output(key, value) {
  appendFileSync(process.env.GITHUB_OUTPUT, key + '=' + value + '\n')
}
function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim()
}
export function publishBranch(snapshot, sha, run = git) {
  const remote = 'refs/remotes/origin/' + branch
  const previous = run('branch', '-r', '--list', 'origin/' + branch) ? run('rev-parse', remote) : null
  const bytes = JSON.stringify(snapshot, null, 2) + '\n'
  if (previous) {
    const origin = run('show', '-s', '--format=%ae', previous)
    const parent = run('rev-parse', previous + '^1')
    if (
      origin !== '41898282+github-actions[bot]@users.noreply.github.com' ||
      run('diff', '--name-only', parent, previous) !== lock
    )
      throw Error('Unexpected changes on sync branch. Review before continuing.')
    if (parent === sha && run('show', previous + ':' + lock) === bytes.trim()) return previous
  }
  if (run('rev-parse', 'HEAD') !== sha || run('status', '--porcelain'))
    throw Error('Expected a clean checkout of the scheduled commit')
  writeFileSync(lock, bytes)
  run('add', '--', lock)
  const parents = ['-p', sha]
  if (previous && previous !== sha) parents.push('-p', previous)
  const commit = run(
    '-c',
    'user.name=github-actions[bot]',
    '-c',
    'user.email=41898282+github-actions[bot]@users.noreply.github.com',
    'commit-tree',
    run('write-tree'),
    ...parents,
    '-m',
    title,
  )
  run('push', 'origin', commit + ':refs/heads/' + branch)
  return commit
}
export async function publish(plan, request = api, push = publishBranch) {
  const owner = repo.split('/')[0]
  const [existing] = await request('pulls?state=open&head=' + owner + ':' + branch + '&base=main')
  if (existing && (!existing.body?.includes(marker) || existing.draft || existing.head.repo.full_name !== repo))
    throw Error('Sync PR under manual control')
  if ((await request('git/ref/heads/main')).object.sha !== base) throw Error('Main changed during discovery')
  const head = push(plan.lock, base)
  const body = report(plan)
  const fields = { title: (plan.review.length ? '[Review] ' : '') + title, body }
  const pr = existing
    ? await request('pulls/' + existing.number, 'PATCH', fields)
    : await request('pulls', 'POST', { ...fields, base: 'main', head: branch })
  if (pr.head.sha !== head) throw Error('Published head moved')
  return { head, number: pr.number, url: pr.html_url }
}
export function ready(pr, head, sha, repository) {
  return (
    pr.state === 'open' &&
    !pr.draft &&
    pr.title === title &&
    pr.body?.includes(marker) &&
    pr.head.repo.full_name === repository &&
    pr.head.ref === branch &&
    pr.base.ref === 'main' &&
    pr.head.sha === head &&
    pr.base.sha === sha &&
    pr.changed_files === 1 &&
    pr.mergeable === true &&
    pr.mergeable_state === 'clean'
  )
}
export function preview(checks, name) {
  const run = checks.find(
    (c) => c.name === name && (c.details_url ?? c.html_url)?.startsWith('https://dash.cloudflare.com/'),
  )
  if (!run || run.status !== 'completed') return false
  if (run.conclusion !== 'success') throw Error('Worker build failed')
  return true
}
export async function merge(number, head, check, request = api) {
  const { check_runs } = await request('commits/' + head + '/check-runs?per_page=100')
  if (!preview(check_runs, check)) return false
  if (check_runs.some((r) => r.status === 'completed' && !['success', 'skipped', 'neutral'].includes(r.conclusion)))
    throw Error('Check failed')
  if (check_runs.some((r) => r.status !== 'completed')) return false
  const pr = await request('pulls/' + number)
  if (pr.mergeable === null || pr.mergeable_state === 'unknown') return false
  if (!ready(pr, head, base, repo)) throw Error('Review needed: branch, checks or base changed')
  const rules = await request('rules/branches/main')
  if (
    !rules.some(
      (rule) =>
        rule.type === 'required_status_checks' &&
        rule.parameters.strict_required_status_checks_policy &&
        rule.parameters.required_status_checks.some((item) => item.context === check),
    )
  )
    throw Error('Require strict preview checks on main before automatic merge')
  if ((await request('git/ref/heads/main')).object.sha !== base) throw Error('Main changed after verification')
  const result = await request('pulls/' + number + '/merge', 'PUT', { sha: head, merge_method: 'squash' })
  if (!result.merged) throw Error('Not merged')
  console.log('Merged ' + result.sha)
  return result.sha
}
export async function deployed(sha, check, request = api) {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw Error('Missing merge commit')
  const { check_runs } = await request('commits/' + sha + '/check-runs?per_page=100')
  return preview(
    check_runs.filter((run) => run.head_sha === sha && run.app?.slug === 'cloudflare-workers-and-pages'),
    check,
  )
}
export async function live(origin, digest, read = fetch, log = console.log) {
  const url = new URL(origin)
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash)
    throw Error('Invalid production origin')
  if (!/^[a-f0-9]{64}$/.test(digest)) throw Error('Invalid production digest')
  const get = async (path) => {
    const target = new URL(path, url)
    target.searchParams.set('revision', digest)
    const response = await read(target, {
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      headers: { 'Cache-Control': 'no-cache', 'User-Agent': 'tracker-catalog-sync' },
    })
    log(path + ' HTTP ' + response.status)
    return response
  }
  const catalog = await get('/cardigann.json')
  if (!catalog.ok) return false
  const actual = createHash('sha256')
    .update(new Uint8Array(await catalog.arrayBuffer()))
    .digest('hex')
  log('Catalogue SHA-256 ' + actual + ' expected ' + digest)
  if (actual !== digest) return false
  const health = await get('/health')
  if (!health.ok) return false
  const healthy = (await health.json().catch(() => null))?.ok === true
  log('Worker healthy ' + healthy)
  return healthy
}
async function until(label, test) {
  for (let i = 0; i < 40; i++) {
    if (await test()) {
      console.log(label + ' passed')
      return
    }
    await delay(15000)
  }
  throw Error(label + ' timed out')
}
if (import.meta.main) {
  const { PLAN, PR, HEAD, MERGED } = process.env
  const config = () => deployment(readFileSync(process.env.NABMUX_CONFIG ?? 'wrangler.toml', 'utf8'), process.env)
  switch (process.argv[2]) {
    case 'publish': {
      const plan = JSON.parse(PLAN)
      const pr = await publish(plan)
      console.log(pr.url)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, pr.url + '\n\n' + report(plan) + '\n')
      output('head', pr.head)
      output('number', pr.number)
      output('safe', !plan.review.length)
      break
    }
    case 'merge': {
      const { check } = config()
      await until('Preview', async () => {
        const sha = await merge(PR, HEAD, check)
        if (sha) output('merged', sha)
        return sha
      })
      break
    }
    case 'live':
    case 'probe': {
      const { origin } = config()
      const digest = createHash('sha256').update(readFileSync('dist/cardigann.json')).digest('hex')
      if (process.argv[2] === 'live') await until('Production', () => live(origin, digest))
      else if (!(await live(origin, digest))) throw Error('Production verification failed')
      break
    }
    case 'deployed': {
      const { check } = config()
      await until('Production deployment ' + MERGED, () => deployed(MERGED, check))
      break
    }
    default:
      throw Error('Unknown command')
  }
}
