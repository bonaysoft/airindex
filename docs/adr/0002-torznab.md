# 0002 Music index boundary

Status: accepted

## Context

The first library client used a second search path and could change provider connections. Independent index clients only need discovery and access to authorized recordings.

## Decision

The public surface consists of Torznab discovery and search, plus the audio enclosures it issues. Source credentials, sessions and client keys belong to the administrator console. A client cannot transfer an account or enumerate its private playlists. There is no master client key.

Results are interleaved by provider rank. Each release has a provider, recording ID and requested quality. An unavailable provider is named in the response header. If every selected provider fails, the service returns an upstream error.

## Consequences

Clients store the release identity and search again when a ticket expires. Download authorization remains subject to the provider. Only administrator sessions can manage connections.
