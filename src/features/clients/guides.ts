import { messages } from './messages'

export type Guide = { client: string; use: string; url: string; path: string; categories: string }

export function guides(endpoint: string): Guide[] {
  const api = new URL(endpoint)
  const url = api.origin
  const path = api.pathname
  const t = messages()
  return [
    { client: 'Lidarr', use: t.uses.music, url, path, categories: '3000' },
    { client: 'Sonarr', use: t.uses.tv, url, path, categories: '5000' },
    { client: 'Radarr', use: t.uses.movies, url, path, categories: '2000' },
    { client: 'Prowlarr', use: t.uses.forward, url, path, categories: t.all },
  ]
}
