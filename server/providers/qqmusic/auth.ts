import { z } from 'zod'
import type { SignedIn } from '../../cookies'
import { accountAvatar } from '../account-avatar'
import { MusicResourceUnavailableError } from '../ports'
import { musicCredentials, type QqMusicConnection, qqMusicCall } from './client'

const profileResult = z.object({ info: z.object({ nick: z.string().trim().min(1), logo: z.unknown().optional() }) })

function normalizeMusicId(value: unknown): string | undefined {
  if (typeof value !== 'string' && !(typeof value === 'number' && Number.isSafeInteger(value))) return undefined
  return String(value).replace(/^o?0*/, '')
}

export async function readQqMusicAccount(connection: QqMusicConnection) {
  const { account } = connection
  if (!account) return null
  try {
    const result = profileResult.safeParse(
      await qqMusicCall('music.UserInfo.userInfoServer', 'GetLoginUserInfo', {}, connection),
    )
    if (!result.success) throw new Error('QQ Music returned an unexpected account profile.')
    const { nick, logo } = result.data.info
    return {
      externalAccountId: account.musicId,
      displayName: nick,
      avatarUrl: accountAvatar(logo, ['qq.com', 'qlogo.cn']),
    }
  } catch (error) {
    if (error instanceof MusicResourceUnavailableError && error.availability.reason === 'authentication_required') {
      return null
    }
    throw error
  }
}

export function qqMusicFromCookies(read: SignedIn) {
  const jar = read('u.y.qq.com')
  return (
    musicCredentials.safeParse({
      musicId: normalizeMusicId(jar.qqmusic_uin ?? jar.wxuin ?? jar.uin),
      musicKey: jar.qqmusic_key ?? jar.qm_keyst,
      expiresAt: null,
    }).data ?? null
  )
}
