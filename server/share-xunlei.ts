import { createHash } from 'node:crypto'
import { z } from 'zod'
import { privateTrackerFetch } from './network'

const client = 'ZUBzD9J_XPXfn7f7'
const version = '1.10.0.2633'
const packageName = 'com.xunlei.browser'
const parts = [
  'uWRwO7gPfdPB/0NfPtfQO+71',
  'F93x+qPluYy6jdgNpq+lwdH1ap6WOM+nfz8/V',
  '0HbpxvpXFsBK5CoTKam',
  'dQhzbhzFRcawnsZqRETT9AuPAJ+wTQso82mRv',
  'SAH98AmLZLRa6DB2u68sGhyiDh15guJpXhBzI',
  'unqfo7Z64Rie9RNHMOB',
  '7yxUdFADp3DOBvXdz0DPuKNVT35wqa5z0DEyEvf',
  'RBG',
  'ThTWPG5eC0UBqlbQ+04nZAptqGCdpv9o55A',
]
const guest = z.object({
  captcha_token: z.string().trim().min(1),
  url: z.literal('').optional(),
  error: z.literal('').optional(),
  error_code: z.literal(0).optional(),
})

export async function xunleiListing(code: string, pwd: string, signal: AbortSignal) {
  if (!/^[\w-]{3,128}$/.test(code)) return null
  const device = crypto.randomUUID().replaceAll('-', '')
  const timestamp = String(Date.now())
  const signature = parts.reduce(
    (value, part) =>
      createHash('md5')
        .update(value + part)
        .digest('hex'),
    client + version + packageName + device + timestamp,
  )
  const headers = {
    'x-device-id': device,
    'x-client-id': client,
    'content-type': 'application/json',
    accept: 'application/json',
  }
  const auth = 'https://xluser-ssl.xunlei.com'
  const init = await privateTrackerFetch(auth, auth + '/v1/shield/captcha/init', {
    method: 'POST',
    signal,
    credentials: 'omit',
    headers: { ...headers, 'x-client-version': version },
    body: JSON.stringify({
      action: 'get:/drive/v1/share',
      captcha_token: '',
      client_id: client,
      device_id: device,
      meta: { timestamp, captcha_sign: '1.' + signature, client_version: version, package_name: packageName },
      redirect_uri: 'xlaccsdk01://xunlei.com/callback?state=harbor',
    }),
  })
  if (init.status !== 200) {
    await init.body?.cancel()
    return null
  }
  const grant = guest.parse(await init.json())
  const query = new URLSearchParams({
    share_id: code,
    pass_code: pwd,
    limit: '100',
    pass_code_token: '',
    page_token: '',
    thumbnail_size: 'SIZE_SMALL',
  })
  const api = 'https://api-pan.xunlei.com'
  const listing = await privateTrackerFetch(api, api + '/drive/v1/share?' + query, {
    method: 'GET',
    signal,
    credentials: 'omit',
    headers: {
      ...headers,
      origin: 'https://pan.xunlei.com',
      referer: 'https://pan.xunlei.com/',
      'x-captcha-token': grant.captcha_token,
    },
  })
  if (listing.status !== 200) {
    await listing.body?.cancel()
    return null
  }
  return listing.json()
}
