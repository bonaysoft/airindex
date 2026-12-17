export type Hit = {
  title: string
  download?: string
  magnet?: string
  details?: string
  category?: number[]
  size?: number
  seeders?: number
  leechers?: number
  grabs?: number
  published?: string
  downloadVolumeFactor?: number
  uploadVolumeFactor?: number
}
export type Options = {
  body?: string
  headers?: Record<string, string>
  method?: 'GET' | 'POST'
  download?: boolean
  follow?: boolean
}
export type Page = { url: string; bytes: Uint8Array; text: string; headers: Headers; status: number }
export type Context = {
  q: string
  cat: number[]
  base: string
  credentials: Record<string, string>
  request: (path: string, options?: Options) => Promise<Page>
}
export type Adapter = {
  id: string
  name: string
  base: string
  access: 'private' | 'semi-private' | 'public'
  fields: string[]
  categories: number[]
  resolvesMagnet?: boolean
  hosts?: string[]
  encoding?: string
  probe?: string
  search: (ctx: Context) => Promise<Hit[]>
  resolve?: (ctx: Context, url: string) => Promise<string | Uint8Array>
}
