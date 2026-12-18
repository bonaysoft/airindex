import { z } from 'zod'
import { privateTrackerFetch } from './network'

const origin = 'https://cloud.189.cn'
const id = z.union([z.string().regex(/^[1-9]\d*$/), z.number().int().positive()])
const success = z.object({
  res_code: z.literal(0),
  errorCode: z.undefined().optional(),
  success: z.literal(true).optional(),
  expireTime: z.number().refine((time) => time === 0 || time > Date.now()),
})
const metadata = success.extend({
  shareId: id,
  fileId: id,
  isFolder: z.boolean(),
  shareMode: z.number().int(),
  reviewStatus: z.literal(1),
  needAccessCode: z.union([z.literal(0), z.literal(1)]),
  accessCode: z.string().optional(),
})
const entries = z.array(z.object({ id })).optional()
const directory = success.extend({
  fileListAO: z.object({ count: z.number().int().positive(), fileList: entries, folderList: entries }),
})

export async function tianyiListing(code: string, pwd: string, signal: AbortSignal): Promise<boolean> {
  async function request(action: string, params: Record<string, string>) {
    const url = new URL(`/api/open/share/${action}.action`, origin)
    url.search = new URLSearchParams(params).toString()
    const response = await privateTrackerFetch(origin, url.href, {
      signal,
      credentials: 'omit',
      headers: { accept: 'application/json;charset=UTF-8', referer: `${origin}/t/${code}`, 'sign-type': '1' },
    })
    if (response.status !== 200) {
      await response.body?.cancel()
      return null
    }
    return response.json()
  }

  try {
    const info = metadata.parse(
      await request('getShareInfoByCodeV2', { shareCode: pwd ? `${code}（访问码：${pwd}）` : code }),
    )
    if (info.needAccessCode && (!pwd || info.accessCode !== pwd)) return false
    const { fileListAO } = directory.parse(
      await request('listShareDir', {
        shareId: String(info.shareId),
        fileId: String(info.fileId),
        shareMode: String(info.shareMode),
        isFolder: String(info.isFolder),
        accessCode: pwd,
        pageNum: '1',
        pageSize: '1',
      }),
    )
    return !!(fileListAO.fileList?.length || fileListAO.folderList?.length)
  } catch {
    return false
  }
}
