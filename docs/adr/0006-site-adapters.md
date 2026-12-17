# 0006 Site adapters and deployment policy

Status: proposed

Supersedes the HTTPS-only and private delivery limitations in 0005.

## Context

An upstream selector can drift for one version of one site. Adding site names to shared request, authentication and UI code makes those changes hard to review. A site's protocol also does not determine which network a deployment trusts.

## Decision

Load corrections by site ID during the catalogue build. Pin the original origin, optionally select the upstream source and version, and apply each change to a separate copy before compilation. Fail the build on unmatched or invalid corrections. The Worker consumes compiled rules and the UI consumes their capability metadata.

For HTTP, local services and I2P, the administrator selects a bound tunnel on each indexer before testing. Limit requests to the origin in the bundled definition. Account actions require same-origin administrator approval and a single-use grant. Hash-only private releases use signed delivery. NabMux executes bundled tracker definitions directly. Torznab is the client-facing protocol. External Torznab endpoints cannot be registered as sources.

## Consequences

A standalone deployment can use the pinned YAML catalogue without a second application. Some rules require additional connectivity, user interaction or an authorized account. Interactive actions cannot run unattended. Signed hash delivery strips tracker credentials and may reduce peer discovery.
