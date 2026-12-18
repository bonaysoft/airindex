import { readFileSync, writeFileSync } from 'node:fs'

const snapshot = new URL('../../shared/telegram-channels.json', import.meta.url)

export function directory(config, readme) {
  const defaults = /func getDefaultChannels\(\) \[\]string \{[\s\S]*?\n\}/.exec(config)?.[0]
  const values = /return \[\]string\{([^}]+)\}/.exec(defaults)?.[1]
  const sample = /^environment=.*?,CHANNELS="([^"\n]+)"/m.exec(readme)?.[1]
  if (!values || !sample) throw Error('PanSou channel sources missing')
  const names = JSON.parse('[' + values + ']')
  if (!names.length || !sample.includes(',')) throw Error('Incomplete PanSou channel list')
  const channels = [...names, ...sample.split(',')].map((name) => {
    const channel = name.trim().toLowerCase()
    if (!/^[a-z][a-z0-9_]{4,31}$/.test(channel)) throw Error('Invalid PanSou channel username')
    return channel
  })
  return [...new Set(channels)].sort()
}

async function read(url) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw Error(url + ' HTTP ' + response.status)
  return response.text()
}

export async function synchronize(load = read, file = snapshot) {
  const { sha } = JSON.parse(await load('https://api.github.com/repos/fish2018/pansou/commits/main'))
  if (!/^[a-f0-9]{40}$/.test(sha)) throw Error('Invalid PanSou revision')
  const root = 'https://raw.githubusercontent.com/fish2018/pansou/' + sha + '/'
  const [config, readme] = await Promise.all([load(root + 'config/config.go'), load(root + 'README.md')])
  const channels = directory(config, readme)
  const previous = readFileSync(file, 'utf8')
  if (channels.length < JSON.parse(previous).length / 2) throw Error('PanSou channel list unexpectedly shrank by over half')
  const content = JSON.stringify(channels, null, 2) + '\n'
  if (content !== previous) writeFileSync(file, content)
  return sha
}

if (import.meta.main) console.log(await synchronize())
