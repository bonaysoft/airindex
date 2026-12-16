import type { ConnectedMusicAccount } from '../ports'
import { weapiRequest } from './client'
import { toProfile } from './mapper'
import type { NeteaseProfile } from './types'

export async function readAccount(cookies: string[]): Promise<ConnectedMusicAccount | null> {
  const response = await weapiRequest<{ profile?: NeteaseProfile }>('/weapi/w/nuser/account/get', {}, cookies)
  return toProfile(response.body.profile)
}
