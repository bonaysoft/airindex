import { z } from 'zod'
import { privateTrackerFetch } from './network'
import { name, type ShareDetails, summarize } from './share-details'

const origin = 'https://share-kd-njs.yun.139.com'
const endpoint = `${origin}/yun-share/richlifeApp/devapp/IOutLink/getOutLinkInfoV6`
const protocolKey = 'PVGDwmcvfs1uV3d1'
const readable = z.object({ illegalResult: z.literal(1), illegalType: z.literal(1) })
const id = z.string().trim().min(1)
const folder = readable.extend({ caID: id, caName: z.unknown().optional() })
const file = readable.extend({ coID: id, coName: z.unknown().optional(), coSize: z.unknown().optional() })
const expiration = z.string().transform((stamp, ctx) => {
  if (stamp === '') return undefined
  const date = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/.exec(stamp)
  if (date) {
    const [, year, month, day, hour, minute, second] = date
    const time = Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${second}+08:00`)
    if (time > Date.now()) return new Date(time).toISOString()
  }
  ctx.addIssue({ code: 'custom', message: 'Invalid or expired share' })
  return z.NEVER
})
const listing = z.object({
  resultCode: z.literal('0'),
  code: z.literal('0'),
  success: z.literal(true),
  data: z
    .object({
      expireTime: expiration,
      nodNum: z.number().int().positive(),
      lkName: z.unknown().optional(),
      nextPageCursor: z.unknown().optional(),
      caLst: z.array(folder).nullish(),
      coLst: z.array(file).nullish(),
    })
    .refine(({ caLst, coLst }) => !!(caLst?.length || coLst?.length)),
})

export async function mobileListing(code: string, pwd: string, signal: AbortSignal): Promise<ShareDetails | false> {
  try {
    const request = {
      getOutLinkInfoReq: {
        account: '',
        linkID: code,
        passwd: pwd,
        caSrt: 1,
        coSrt: 1,
        srtDr: 0,
        bNum: 1,
        pCaID: 'root',
        eNum: 1,
      },
      commonAccountInfo: { account: '', accountType: 1 },
    }
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(protocolKey), 'AES-CBC', false, [
      'encrypt',
      'decrypt',
    ])
    const iv = crypto.getRandomValues(new Uint8Array(16))
    const cipher = await crypto.subtle.encrypt(
      { name: 'AES-CBC', iv },
      key,
      new TextEncoder().encode(JSON.stringify(request)),
    )
    const raw = Buffer.concat([iv, new Uint8Array(cipher)])
    const response = await privateTrackerFetch(origin, endpoint, {
      method: 'POST',
      credentials: 'omit',
      signal,
      headers: {
        'content-type': 'application/json',
        'hcy-cool-flag': '1',
        'x-deviceinfo': `||3|12.27.0|||${crypto.randomUUID().replaceAll('-', '')}||||||`,
        origin: 'https://yun.139.com',
        referer: 'https://yun.139.com/',
      },
      body: JSON.stringify(raw.toString('base64')),
    })
    if (response.status !== 200) {
      await response.body?.cancel()
      return false
    }
    const encoded = (await response.text()).trim()
    if (!z.base64().safeParse(encoded).success) return false
    const encrypted = Buffer.from(encoded, 'base64')
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-CBC', iv: encrypted.subarray(0, 16) },
      key,
      encrypted.subarray(16),
    )
    const { data } = listing.parse(JSON.parse(new TextDecoder().decode(plain)))
    const entries = [
      ...(data.caLst ?? []).map((f) => ({ folder: true, name: f.caName })),
      ...(data.coLst ?? []).map((f) => ({ folder: false, name: f.coName, size: f.coSize })),
    ]
    return summarize(entries, data.nextPageCursor && entries.length === data.nodNum ? undefined : data.nodNum, {
      shareName: name(data.lkName),
      expiresAt: data.expireTime,
    })
  } catch {
    return false
  }
}
