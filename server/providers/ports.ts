import type { MusicProxy } from './music-proxy'

export type ConnectorAuthMode = string
export interface ConnectorAuthField {
  name: string
  type: 'text' | 'password'
  required: boolean
}

export type ConnectorAuthChallenge =
  | {
      type: 'qr'
      url: string
      format?: 'image'
      purpose: 'login' | 'verification'
      progress: 'waiting_scan' | 'waiting_confirmation'
      expiresAt: string
    }
  | {
      type: 'form'
      action: string
      fields: ConnectorAuthField[]
      expiresAt: string
    }
  | {
      type: 'redirect'
      url: string
      expiresAt: string
    }
  | {
      type: 'device'
      url: string
      userCode: string
      interval: number
      expiresAt: string
    }

export type MusicDownloadQuality = 'standard' | 'exhigh' | 'lossless' | 'hires'
export type MusicReleaseKind =
  | 'album'
  | 'single'
  | 'ep'
  | 'compilation'
  | 'soundtrack'
  | 'live'
  | 'broadcast'
  | 'other'
  | 'unknown'
export const MUSIC_DOWNLOAD_STATUSES = ['available', 'unavailable', 'unknown'] as const
export type MusicDownloadStatus = (typeof MUSIC_DOWNLOAD_STATUSES)[number]
export const MUSIC_AVAILABILITY_REASONS = [
  'membership_required',
  'purchase_required',
  'trial_only',
  'region_restricted',
  'removed_or_unlicensed',
  'authentication_required',
  'risk_control',
  'rate_limited',
  'provider_unavailable',
  'provider_error',
  'malformed_response',
] as const
export type MusicAvailabilityReason = (typeof MUSIC_AVAILABILITY_REASONS)[number]

export interface MusicReleaseInput extends ImportedMusicRelease {
  provider: string
  discNumber: number | null
  trackNumber: number | null
  metadataUpdatedAt?: string | null
}
export interface ImportedMusicTrack {
  provider: string
  externalId: string
  mediaKey: string
  title: string
  artists: string[]
  release: MusicReleaseInput | null
  coverUrl: string | null
  durationMs: number | null
  isrcs: string[]
  addedAt?: string | null
}

export type MusicAvailabilityProviderDetails = Record<string, string | number | boolean | null>

export interface ImportedMusicPlaylist {
  externalId: string
  title: string
  description: string | null
  coverUrl: string | null
  ownerName: string | null
  trackCount: number
  remoteUpdatedAt: string | null
}

export interface ImportedMusicRelease {
  externalId: string
  title: string
  artists: string[]
  releaseDate: string | null
  releaseType: MusicReleaseKind
  providerReleaseType: string | null
  coverUrl: string | null
}

export interface ConnectedMusicAccount {
  externalAccountId: string
  displayName: string
  avatarUrl: string | null
}

export interface ConnectorAuthStartInput {
  method: string
  input: Record<string, string>
}

export interface ConnectorAuthContinueInput {
  action: string
  input: Record<string, string>
}

export type ConnectorAuthTransition =
  | {
      status: 'pending'
      state: unknown
      challenge: ConnectorAuthChallenge
    }
  | {
      status: 'connected'
      credentials: unknown
      account: ConnectedMusicAccount
    }
  | {
      status: 'expired' | 'failed'
    }

export interface MusicPlatformAuth {
  modes: readonly ConnectorAuthMode[]
  start(input: ConnectorAuthStartInput): Promise<ConnectorAuthTransition>
  continue(state: unknown, input: ConnectorAuthContinueInput): Promise<ConnectorAuthTransition>
}

export type MusicPlatformCapability = 'profiles' | 'download'

export type MusicPlatformProfile = ConnectedMusicAccount

export interface MusicPlatformSession {
  findProfile(input: string): Promise<MusicPlatformProfile[]>
  listPlaylists(profileId: string): Promise<ImportedMusicPlaylist[]>
  listTracks(playlistId: string): Promise<ImportedMusicTrack[]>
  getReleases(releaseIds: string[]): Promise<ImportedMusicRelease[]>
  account(): Promise<MusicPlatformProfile | null>
  membershipExpired?(): Promise<boolean>
  checkTrackAvailability(trackIds: string[]): Promise<MusicTrackAvailabilityCheckResult>
  resolve(input: {
    trackId: string
    quality: MusicDownloadQuality
    durationMs?: number | null
  }): Promise<ResolvedMusicResource>
}

export interface MusicPlatformConnection {
  proxy: MusicProxy | null
}

export interface MusicPlatform {
  id: string
  capabilities: readonly MusicPlatformCapability[]
  accountAuth?: MusicPlatformAuth
  acceptsProxy?: boolean
  open(account: unknown | null, connection?: MusicPlatformConnection): MusicPlatformSession
}

export interface MusicTrackAvailabilityCheckResult {
  results: Map<string, MusicTrackAvailabilityResult>
  interrupted: MusicAvailabilityInterruption | null
}

export interface MusicTrackAvailabilityResult {
  status: MusicDownloadStatus
  reason: MusicAvailabilityReason | null
  providerCode: string | null
  providerDetails: MusicAvailabilityProviderDetails
}

export interface MusicAvailabilityInterruption {
  reason: Extract<
    MusicAvailabilityReason,
    'authentication_required' | 'risk_control' | 'rate_limited' | 'provider_error'
  >
  providerCode: string | null
  message: string
}

export function isMusicSourceBusy(error: unknown): boolean {
  if (!(error instanceof MusicResourceUnavailableError)) return false
  const { reason } = error.availability
  return reason === 'risk_control' || reason === 'rate_limited'
}

export interface ResolvedMusicResource {
  url: string
  headers: Record<string, string>
  quality: MusicDownloadQuality
  extension: string
  contentType: string | null
  contentLength: number | null
}

export class MusicResourceUnavailableError extends Error {
  constructor(
    message: string,
    public readonly availability: MusicTrackAvailabilityResult = {
      status: 'unavailable',
      reason: 'provider_unavailable',
      providerCode: null,
      providerDetails: {},
    },
  ) {
    super(message)
    this.name = 'MusicResourceUnavailableError'
  }
}
