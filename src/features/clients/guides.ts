export type Guide = { client: string; use: string; url: string; path: string; categories: string }

export function guides(endpoint: string): Guide[] {
  const api = new URL(endpoint)
  const url = api.origin
  const path = api.pathname
  return [
    { client: 'Lidarr', use: '音乐', url, path, categories: '3000' },
    { client: 'Sonarr', use: '剧集', url, path, categories: '5000' },
    { client: 'Radarr', use: '电影', url, path, categories: '2000' },
    { client: 'Prowlarr', use: '转发给其他客户端', url, path, categories: '全部' },
  ]
}
