# 0009 The client decides when to stop searching

Status: Accepted

## Context

Only the client knows whether a release satisfies its quality and matching rules. A single result from a recording catalogue cannot satisfy a whole album request.

## Decision

Advertise versioned routing through Torznab capabilities. Select compatible sources before dispatch and let clients opt into successive groups of sources. Keep short-lived reuse local to batched searches and partition it by client, source credentials and network revision.

## Consequences

Stopping at the first nonempty response would hide acceptable releases. Clients may continue until their rules accept a release, or omit batching for complete searches and immediate diagnostics. Different isolates may perform the same work.
