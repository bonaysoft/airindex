import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { directory, synchronize } from './telegram.mjs'

const config = 'func getDefaultChannels() []string {\n return []string{"Movies", "NewChannel"}\n}'
const sample = 'environment=PORT=8888,CHANNELS="tv_channels,Movies,MOVIES",ENABLED_PLUGINS="other"'
const sha = 'a'.repeat(40)

test('[spec: telegram/directory] normalize distinct default and deployment channels', () => {
  expect(directory(config, sample)).toEqual(['movies', 'newchannel', 'tv_channels'])
  expect(() => directory(config, sample.replace('Movies', '../other'))).toThrow()
  expect(() => directory('no default', sample)).toThrow()
})

test('[spec: telegram/directory] pin both sources to one revision and keep the snapshot on upstream failure', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nabmux-channels-'))
  const file = join(dir, 'channels.json')
  try {
    const source = (readme: string) => async (url: string) => {
      if (url.endsWith('/commits/main')) return JSON.stringify({ sha })
      expect(url).toContain('/' + sha + '/')
      if (url.endsWith('/config/config.go')) return config
      if (!readme) throw Error('HTTP 503')
      return readme
    }
    writeFileSync(file, '["existing"]')
    expect(await synchronize(source(sample), file)).toBe(sha)
    const saved = readFileSync(file, 'utf8')
    expect(JSON.parse(saved)).toEqual(['movies', 'newchannel', 'tv_channels'])
    for (const invalid of ['', '<html>Temporarily unavailable</html>']) {
      await expect(synchronize(source(invalid), file)).rejects.toThrow()
      expect(readFileSync(file, 'utf8')).toEqual(saved)
    }
  } finally {
    rmSync(dir, { recursive: true })
  }
})
