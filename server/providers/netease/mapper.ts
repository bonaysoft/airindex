import type { ConnectedMusicAccount, SearchTrack } from '../ports'
import type { NeteaseProfile, NeteaseSong } from './types'

export function toProfile(value: NeteaseProfile | undefined): ConnectedMusicAccount | null {
  if (!value?.userId || !value.nickname) return null
  return { externalAccountId: String(value.userId), displayName: value.nickname, avatarUrl: value.avatarUrl ?? null }
}

export function toTrack(value: NeteaseSong): SearchTrack | null {
  if (!value.id || !value.name) return null
  return {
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

function positiveInteger(value: string | number | undefined): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value > 0 ? value : null
  const match = value?.match(/\d+/)
  if (!match) return null
  const parsed = Number(match[0])
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
}
