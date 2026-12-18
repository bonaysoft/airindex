import { z } from 'zod'
import { privateTrackerFetch } from './network'
import { mobileListing } from './share-mobile'
import { pikpakListing } from './share-pikpak'
import { tianyiListing } from './share-tianyi'
import type { TelegramResult } from './telegram'

export type Share = Extract<TelegramResult, { delivery: 'cloudshare' }>
const token = z.string().trim().min(1)
const id = z.union([token, z.number().positive()])
const ok = z.literal(0)
const entries = (field: string) => z.array(z.object({ [field]: id })).nonempty()
const quark = z.object({ status: z.literal(200), code: ok })
const expiry = z
  .number()
  .refine((value) => value === 0 || value > Date.now())
  .optional()
const active = z.union([z.literal(0), z.literal(1)]).optional()

async function request(
  url: string,
  signal: AbortSignal,
  referer: string,
  body?: string,
  headers: Record<string, string> = {},
) {
  const response = await privateTrackerFetch(new URL(url).origin, url, {
    method: body ? 'POST' : 'GET',
    signal,
    body,
    credentials: 'omit',
    headers: {
      accept: 'application/json',
      referer,
      origin: new URL(referer).origin,
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
  })
  if (response.status !== 200) {
    await response.body?.cancel()
    return null
  }
  return response.json()
}

async function listing(share: Share, signal: AbortSignal) {
  const code = share.id.split(':')[1]
  const pwd = share.passcode ?? ''
  switch (share.provider) {
    case 'mobile':
      return mobileListing(code, pwd, signal)
    case 'tianyi':
      return tianyiListing(code, pwd, signal)
    case 'pikpak':
      return pikpakListing(code, pwd, signal)
    case 'xunlei': {
      const ref = 'https://pan.xunlei.com/'
      const client = 'Xqp0kJBXWhwaTpB6'
      const device = crypto.randomUUID().replaceAll('-', '')
      const headers = { 'x-client-id': client, 'x-device-id': device, 'x-client-version': '1.0.0' }
      const session = await request(
        'https://xluser-ssl.xunlei.com/v1/shield/captcha/init',
        signal,
        ref,
        JSON.stringify({
          action: 'get:/drive/v1/share',
          client_id: client,
          device_id: device,
          meta: { package_name: 'pan.xunlei.com', client_version: '1.0.0', timestamp: String(Date.now()) },
        }),
        headers,
      )
      const grant = z
        .object({ captcha_token: token, url: z.literal('').optional(), error: z.undefined().optional() })
        .parse(session)
      const query = new URLSearchParams({ share_id: code, pass_code: pwd, limit: '1', thumbnail_size: 'SIZE_SMALL' })
      const files = await request('https://api-pan.xunlei.com/drive/v1/share?' + query, signal, ref, undefined, {
        ...headers,
        'x-captcha-token': grant.captcha_token,
      })
      return z
        .object({
          share_status: z.literal('OK'),
          share_id: z.literal(code).optional(),
          error_code: ok.optional(),
          error: z.literal('').optional(),
          files: entries('id'),
        })
        .safeParse(files).success
    }
    case 'guangya': {
      const get = async (action: string, body: object) => {
        const data = await request(
          'https://api.guangyapan.com/userres/v1/get_share_' + action,
          signal,
          'https://www.guangyapan.com/',
          JSON.stringify(body),
        )
        return z.object({ code: ok.optional(), msg: z.literal('success'), data: z.unknown() }).parse(data).data
      }
      const summary = z
        .object({
          shareId: z.literal(code),
          shareStatus: z.literal(1),
          needCode: z.boolean().optional(),
          leftTime: z.number().refine((n) => n === -1 || n > 0),
        })
        .parse(await get('summary', { shareId: code }))
      if (summary.needCode && !pwd) return false
      const { accessToken } = z
        .object({ accessToken: token })
        .parse(await get('access_token', { shareId: code, code: pwd }))
      const files = await get('page_files_list', { accessToken, pageSize: 1, orderBy: 0, sortType: 0 })
      return z
        .object({
          list: z
            .array(
              z.object({
                fileId: id,
                auditStatus: z
                  .number()
                  .refine((n) => n !== 3)
                  .optional(),
              }),
            )
            .nonempty(),
        })
        .safeParse(files).success
    }
    case 'uc':
    case 'quark': {
      const uc = share.provider === 'uc'
      const base = (uc ? 'https://pc-api.uc.cn' : 'https://drive-pc.quark.cn') + '/1/clouddrive/share/sharepage/'
      const ref = uc ? 'https://drive.uc.cn/' : 'https://pan.quark.cn/'
      const pr = uc ? 'UCBrowser' : 'ucpro'
      const result = await request(
        base + 'token?pr=' + pr + '&fr=pc',
        signal,
        ref,
        JSON.stringify({ pwd_id: code, passcode: pwd, support_visit_limit_private_share: true }),
      )
      const { data } = quark.extend({ data: z.object({ stoken: token, expired_at: expiry }) }).parse(result)
      const params = new URLSearchParams({
        pwd_id: code,
        stoken: data.stoken,
        ver: '2',
        pr,
        pdir_fid: '0',
        _size: '1',
        _fetch_share: '1',
      })
      const detail = await request(base + 'detail?' + params, signal, ref)
      return quark
        .extend({
          data: z.object({
            list: entries('fid'),
            is_expire: z.literal(false).optional(),
            share: z
              .object({ status: z.literal(1), expired_at: expiry, partial_violation: z.literal(false).optional() })
              .optional(),
          }),
        })
        .safeParse(detail).success
    }
    case 'aliyundrive': {
      const base = 'https://api.aliyundrive.com'
      const ref = 'https://www.alipan.com/'
      const result = await request(
        base + '/v2/share_link/get_share_token',
        signal,
        ref,
        JSON.stringify({ share_id: code, share_pwd: pwd }),
      )
      const { share_token } = z.object({ share_token: token, code: z.undefined().optional() }).parse(result)
      const files = await request(
        base + '/adrive/v2/file/list_by_share',
        signal,
        ref,
        JSON.stringify({ share_id: code, parent_file_id: 'root', limit: 1 }),
        { 'x-share-token': share_token },
      )
      return z.object({ items: entries('file_id'), code: z.undefined().optional() }).safeParse(files).success
    }
    case '115': {
      if (!pwd) return false
      const params = new URLSearchParams({ share_code: code, receive_code: pwd, limit: '1', offset: '0', cid: '' })
      const files = await request(
        'https://115cdn.com/webapi/share/snap?' + params,
        signal,
        'https://115cdn.com/s/' + code,
        undefined,
        { 'x-requested-with': 'XMLHttpRequest' },
      )
      return z
        .object({
          state: z.literal(true),
          errno: ok.optional(),
          data: z.object({
            share_state: active,
            shareinfo: z.object({ share_state: active, forbid_reason: z.literal('').optional() }).optional(),
            list: z.array(z.union([z.object({ fid: id }), z.object({ cid: id })])).nonempty(),
          }),
        })
        .safeParse(files).success
    }
    case 'baidu': {
      if (!code.startsWith('1')) return false
      const short = code.slice(1)
      const base = 'https://pan.baidu.com/share/'
      const headers: Record<string, string> = {}
      if (pwd) {
        const verified = await request(
          base + 'verify?surl=' + short,
          signal,
          share.url,
          new URLSearchParams({ pwd, vcode: '', vcode_str: '' }).toString(),
          { 'content-type': 'application/x-www-form-urlencoded' },
        )
        const { randsk } = z.object({ errno: ok, randsk: token.regex(/^[\w%+./=-]+$/) }).parse(verified)
        headers.cookie = 'BDCLND=' + randsk
      }
      const files = await request(
        base + 'list?web=1&page=1&num=1&root=1&clienttype=0&shorturl=' + short,
        signal,
        share.url,
        undefined,
        headers,
      )
      return z.object({ errno: ok, list: entries('fs_id') }).safeParse(files).success
    }
    case '123pan': {
      const params = new URLSearchParams({
        shareKey: code,
        SharePwd: pwd,
        ParentFileId: '0',
        Page: '1',
        limit: '1',
        next: '0',
        orderBy: 'file_id',
        orderDirection: 'desc',
      })
      const files = await request('https://www.123865.com/api/share/get?' + params, signal, share.url)
      return z
        .object({
          code: ok,
          data: z.object({
            Expired: z.literal(false),
            IsPaidPreview: z.literal(false).optional(),
            InfoList: entries('FileId'),
          }),
        })
        .safeParse(files).success
    }
    default:
      return false
  }
}

export async function confirmed(share: Share, timeout = 6000) {
  try {
    return await listing(share, AbortSignal.timeout(timeout))
  } catch {
    return false
  }
}
