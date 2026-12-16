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
export type MusicAvailabilityReason =
  | 'membership_required'
  | 'purchase_required'
  | 'trial_only'
  | 'region_restricted'
  | 'removed_or_unlicensed'
  | 'authentication_required'
  | 'risk_control'
  | 'rate_limited'
  | 'provider_unavailable'
  | 'provider_error'
  | 'malformed_response'

export interface SearchTrack {
  id: string
  title: string
  artists: string[]
  album?: string
  durationMs?: number
  coverUrl?: string | null
  release?: {
    title: string
    artists: string[]
    releaseDate: string | null
    discNumber: number | null
    trackNumber: number | null
    coverUrl: string | null
  } | null
}

export type MusicAvailabilityProviderDetails = Record<string, string | number | boolean | null>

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

export interface MusicPlatformSession {
  account(): Promise<ConnectedMusicAccount | null>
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
  accountAuth?: MusicPlatformAuth
  acceptsProxy?: boolean
  open(account: unknown | null, connection?: MusicPlatformConnection): MusicPlatformSession
}

export interface MusicTrackAvailabilityResult {
  status: 'unavailable' | 'unknown'
  reason: MusicAvailabilityReason
  providerCode: string | null
  providerDetails: MusicAvailabilityProviderDetails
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
