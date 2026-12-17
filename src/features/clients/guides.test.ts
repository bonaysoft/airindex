import { expect, test } from 'vitest'
import { guides } from './guides'

test('[spec: clients/setup-guide] give each media client the address, API path and categories it uses', () => {
  const list = guides('https://index.example.org/api')
  expect(list.map((g) => [g.client, g.url, g.path, g.categories])).toEqual([
    ['Lidarr', 'https://index.example.org', '/api', '3000'],
    ['Sonarr', 'https://index.example.org', '/api', '5000'],
    ['Radarr', 'https://index.example.org', '/api', '2000'],
    ['Prowlarr', 'https://index.example.org', '/api', 'All'],
  ])
})
