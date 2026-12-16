import type { MusicPlatform } from '../ports'
import { qqMusicAuth, readQqMusicAccount } from './auth'
import { musicCredentials, qqMusicConnection } from './client'
import { resolveQqMusicTrack } from './resource'

export const qqMusicPlatform: MusicPlatform = {
  id: 'qqmusic',
  accountAuth: qqMusicAuth,

  open(value) {
    const connection = qqMusicConnection(musicCredentials.safeParse(value).data ?? null)
    return {
      account: () => readQqMusicAccount(connection),
      resolve: (input) => resolveQqMusicTrack(connection, input),
    }
  },
}
