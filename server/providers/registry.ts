import { catalogues } from './catalogues'
import { kuwoMusicPlatform } from './kuwo'
import { searchKuwo } from './kuwo/search'
import { neteaseMusicPlatform, search } from './netease'
import type { MusicPlatform, SearchTrack } from './ports'
import { qqMusicPlatform } from './qqmusic'
import { searchQQ } from './qqmusic/search'

function connected(
  platform: MusicPlatform,
  name: string,
  search: (account: unknown, q: string) => Promise<SearchTrack[]>,
  qualities = ['standard', 'exhigh', 'lossless', 'hires'],
) {
  return {
    id: platform.id,
    type: 'music' as const,
    platform,
    name,
    search,
    qualities,
    fields: [],
    importable: true,
    required: false,
    probe: '晴天',
  }
}
export const musicCatalogues = [
  connected(neteaseMusicPlatform, '网易云音乐', search),
  connected(qqMusicPlatform, 'QQ 音乐', searchQQ),
  connected(kuwoMusicPlatform, '酷我音乐', searchKuwo, ['standard']),
  ...catalogues,
]
