# 0006 Site adapters and deployment policy

Status: proposed

Supersedes the HTTPS-only and private delivery limitations in 0005.

## Context

An upstream selector can drift for one version of one site. Adding site names to shared request, authentication and UI code makes those changes hard to review. A site's protocol also does not determine which network a deployment trusts.

## Decision

Load corrections by site ID during the catalogue build. Pin the original origin, optionally select the upstream source and version, and apply each change to a separate copy before compilation. Fail the build on unmatched or invalid corrections. The Worker consumes compiled rules and the UI consumes their capability metadata.

Keep route authorization in the deployment. HTTP, local services and I2P require an explicit per-site tunnel binding. Account actions require same-origin administrator approval and a single-use grant. Hash-only private releases use signed delivery. Native indexers run in the operator's Jackett or Prowlarr service through individually configured Torznab endpoints. Bind stored secrets to the configured endpoint.

## Consequences

A standalone deployment can use the pinned YAML catalogue without a second application. Some rules require additional connectivity, user interaction or an authorized account. Interactive actions cannot run unattended. Signed hash delivery strips tracker credentials and may reduce peer discovery. An upstream endpoint change requires reauthentication.
