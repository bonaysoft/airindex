import { avista, speedApp } from './families/bearer'
import { gazelle } from './families/gazelle'
import type { Adapter } from './types'

export const families: Adapter[] = [
  gazelle('AlphaRatio', 'alpharatio.cc', 'cookie'),
  gazelle('BrokenStones', 'brokenstones.is', 'cookie'),
  gazelle('Crumbs', 'crumbs.wtf', 'token'),
  gazelle('DICMusic', 'dicmusic.com', 'cookie'),
  gazelle('DesiGaane', 'desigaane.rocks', 'key'),
  gazelle('GazelleGames', 'gazellegames.net', 'games'),
  gazelle('GreatPosterWall', 'greatposterwall.com', 'cookie'),
  gazelle('Orpheus', 'orpheus.network', 'token'),
  gazelle('Redacted', 'redacted.sh', 'key'),
  gazelle('SecretCinema', 'secret-cinema.pw', 'cookie'),
  gazelle('Simurg', 'simurg.world', 'token'),
  ...['AvistaZ', 'AnimeZ', 'CinemaZ', 'ExoticaZ', 'PrivateHD'].map(avista),
  speedApp('SpeedApp', 'speedapp.io'),
  speedApp('RetroFlix', 'retroflix.net'),
]
