import { catalogues } from './catalogues'
import { fivesingMusicPlatform, searchFivesing } from './fivesing'
import { kuwoMusicPlatform } from './kuwo'
import { searchKuwo } from './kuwo/search'
import { miguMusicPlatform, searchMigu } from './migu'
import { neteaseMusicPlatform, search } from './netease'
import type { MusicPlatform, SearchTrack } from './ports'
import { qianqianMusicPlatform, searchQianqian } from './qianqian'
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
    importable: !!platform.browser,
    required: false,
    probe: '晴天',
  }
}
export const musicCatalogues = [
  connected(neteaseMusicPlatform, '网易云音乐', search),
  connected(qqMusicPlatform, 'QQ 音乐', searchQQ),
  connected(kuwoMusicPlatform, '酷我音乐', searchKuwo, ['standard']),
  connected(miguMusicPlatform, '咪咕音乐', searchMigu, ['standard']),
  connected(qianqianMusicPlatform, '千千音乐', searchQianqian, ['standard']),
  connected(fivesingMusicPlatform, '5sing', searchFivesing, ['standard']),
  ...catalogues,
]
