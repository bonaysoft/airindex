# 0001 Source identity

Status: accepted

## Context
The same song may have several recordings and providers. A catalogue identifier alone cannot specify the provider account entitled to retrieve it.

## Decision
The index owns platform credentials and resolves a provider and track pair when a download begins. Consumers keep provider identities, never platform cookies. A Torznab audio enclosure is an HTTP file, separate from a torrent. The index has no metadata service dependency.

## Consequences
Consumers must distinguish audio enclosures from torrents. Playlist expansion retains the original track identity even when the title changes.
