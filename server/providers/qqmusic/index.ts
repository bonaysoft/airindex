import type { MusicPlatform } from '../ports'
import { qqMusicAuth, readQqMusicAccount } from './auth'
import { musicCredentials, qqMusicConnection } from './client'
import { resolveQqMusicTrack } from './resource'

export const qqMusicPlatform: MusicPlatform = {
  id: 'qqmusic',
  accountAuth: qqMusicAuth,
  acceptsProxy: true,
  open(value, options) {
    const connection = qqMusicConnection(musicCredentials.safeParse(value).data ?? null, options?.proxy ?? null)
    return {
      account: () => readQqMusicAccount(connection),
      resolve: (input) => resolveQqMusicTrack(connection, input),
    }
  },
}
