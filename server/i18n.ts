import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { type Locale, requestLocale } from '../shared/locale'

const en = {
  titles: {
    400: 'Invalid request',
    401: 'Sign in or check the access key',
    403: 'Access denied',
    404: 'Indexer not found',
    409: 'The indexer cannot provide this resource',
    410: 'The link has expired',
    413: 'Request too large',
    416: 'Invalid audio range',
  } as Record<number, string>,
  unavailable: 'The indexer is temporarily unavailable',
  problems: {
    membership_required: 'This track requires an active membership.',
    purchase_required: 'This track must be purchased separately.',
    trial_only: 'This account can only preview the track, not download the full file.',
    region_restricted: 'This track is not available in the current region.',
    authentication_required: 'Connect the indexer or sign in again.',
    removed_or_unlicensed: 'This track has been removed or is not licensed.',
    risk_control: 'The platform is temporarily limiting access. Try again later.',
    rate_limited: 'Too many requests. Try again later.',
    incomplete: 'This indexer cannot provide the full track.',
    account_mismatch: 'Account verification failed. Reconnect the account.',
    tracker_conflict: 'This site is already added on this exit. Manage the existing indexer instead.',
    channel_empty: 'No verified share or magnet found in the sampled posts.',
    tracker_login: 'Signing in to the site failed or expired. Sign in again.',
    tunnel:
      'The tunnel cannot reach the target service. Check the network exit. NabMux did not switch to a direct connection.',
  },
  action: {
    page: 'Confirm download action',
    thanks: 'send thanks',
    comment: 'post a comment',
    login: 'sign in again',
    confirm: (label: string) => `Confirm: ${label}`,
    submit: (label: string) => `Confirm, ${label} and download`,
    commentField: 'This comment will be posted with the site account',
    loginNote:
      'This download requires signing in to the site again. The username and password are used for this sign-in only and are not saved.',
    username: 'Site username',
    password: 'Site password',
    thanksNote: 'The site account will send one thank-you to the uploader of this resource.',
    adminNote:
      'Sign in to this console as the administrator first. Only this action is authorized. Close the page to cancel.',
  },
}

const zh: typeof en = {
  titles: {
    400: '请求参数有误',
    401: '请先登录或检查访问密钥',
    403: '无权访问',
    404: '未找到索引器',
    409: '索引器无法提供该资源',
    410: '链接已失效',
    413: '请求过大',
    416: '音频范围无效',
  },
  unavailable: '索引器暂时无法响应',
  problems: {
    membership_required: '此曲需要有效会员。',
    purchase_required: '此曲需要单独购买。',
    trial_only: '当前账号只能试听，无法下载完整文件。',
    region_restricted: '此曲在当前地区不可用。',
    authentication_required: '请先连接索引器或重新登录。',
    removed_or_unlicensed: '此曲已下架或暂未获授权。',
    risk_control: '平台暂时限制了访问，请稍后重试。',
    rate_limited: '请求过于频繁，请稍后再试。',
    incomplete: '当前索引器无法提供完整歌曲。',
    account_mismatch: '账号验证失败，请重新连接账号。',
    tracker_conflict: '这个出口已添加该站点，请管理已有索引器。',
    channel_empty: '所检查的帖子中没有通过验证的网盘分享或磁力链接。',
    tracker_login: '站点登录失败或已过期，请重新登录。',
    tunnel: '隧道无法连接目标服务，请检查网络出口。未切换到直连。',
  },
  action: {
    page: '确认取件操作',
    thanks: '发送致谢',
    comment: '发表评论',
    login: '重新登录',
    confirm: (label) => `确认${label}`,
    submit: (label) => `确认${label}并取件`,
    commentField: '将以站点账号发表以下评论',
    loginNote: '本次取件需要重新登录站点。账号和密码仅用于此次登录，不会保存。',
    username: '站点用户名',
    password: '站点密码',
    thanksNote: '将以站点账号向该资源的发布者发送一次致谢。',
    adminNote: '请先在本站登录管理员账号。仅授权本次操作，取消请关闭页面。',
  },
}

const messages: Record<Locale, typeof en> = { en, zh }
export const localeOf = (c: Context) => requestLocale(c.req.header('Cookie'), c.req.header('Accept-Language'))
export const messagesFor = (c: Context) => messages[localeOf(c)]

export type ProblemCode = keyof typeof en.problems
export const problemText = (c: Context, code: string) =>
  Object.hasOwn(en.problems, code) ? messagesFor(c).problems[code as ProblemCode] : undefined

export class Problem extends HTTPException {
  constructor(
    status: ContentfulStatusCode,
    readonly code: ProblemCode,
  ) {
    super(status, { message: en.problems[code] })
  }
}
