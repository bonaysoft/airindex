import type { ConnectedMusicAccount, MusicDownloadQuality, SearchTrack } from '../ports'
import type { NeteasePrivilege, NeteaseProfile, NeteaseSong } from './types'

export function toProfile(value: NeteaseProfile | undefined): ConnectedMusicAccount | null {
  if (!value?.userId || !value.nickname) return null
  return { externalAccountId: String(value.userId), displayName: value.nickname, avatarUrl: value.avatarUrl ?? null }
}

const LOSSLESS_BITRATE = 999_000
const EXHIGH_BITRATE = 320_000
const HIRES_LEVELS = new Set(['hires', 'jyeffect', 'sky', 'dolby', 'jymaster'])

export function toTrack(value: NeteaseSong, privilege = value.privilege): SearchTrack | null {
  if (!value.id || !value.name) return null
  return {
    ...(privilege ? { qualities: qualities(value, privilege) } : {}),
    id: String(value.id),
    album: value.al?.name || undefined,
    title: value.name,
    artists: (value.ar ?? []).flatMap((artist) => (artist.name ? [artist.name] : [])),
    release: value.al?.id
      ? {
          title: value.al.name ?? '',
          artists: [],
          releaseDate: null,
          coverUrl: value.al.picUrl ?? null,
          discNumber: positiveInteger(value.cd),
          trackNumber: positiveInteger(value.no),
        }
      : null,
    coverUrl: value.al?.picUrl ?? null,
    durationMs: value.dt ?? undefined,
  }
}

// [spec: music/search-retrievable]
function qualities(song: NeteaseSong, { pl = 0, plLevel = '' }: NeteasePrivilege): MusicDownloadQuality[] {
  if (pl <= 0) return []
  const offered: MusicDownloadQuality[] = ['standard']
  if (song.h && pl >= EXHIGH_BITRATE) offered.push('exhigh')
  if (song.sq && pl >= LOSSLESS_BITRATE) offered.push('lossless')
  if (song.hr && pl >= LOSSLESS_BITRATE && HIRES_LEVELS.has(plLevel)) offered.push('hires')
  return offered
}

function positiveInteger(value: string | number | undefined): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value > 0 ? value : null
  const match = value?.match(/\d+/)
  if (!match) return null
  const parsed = Number(match[0])
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
}
