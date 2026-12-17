# 0003 Per-source network exits

Status: accepted

## Context

The original QQ connection sent only its RPCs through a proxy. The file probe, final download and other provider operations could take different routes. Users already operate Cloudflare Tunnel connectors.

## Decision

Discover Workers VPC Network bindings named `EXIT_*` at runtime. Production upgrades inherit these bindings from the active deployment. Previews do not inherit them. Store each provider's selected alias and revision separately from its encrypted credentials. Scope all provider HTTP traffic to the selected network during each operation. Allow only HTTPS requests to supported platform hosts through the binding. Never take a destination URL from a client. Keep identity-provider traffic independent.

## Consequences

No additional daemon or publicly reachable reverse proxy is required. A deployment principal needs permission to bind the tunnel. A missing selected binding causes an error. Changing selection invalidates outstanding tickets and login state. Testing an exit is restricted to a fixed endpoint and returns only its region and colo.
