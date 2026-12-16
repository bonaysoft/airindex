# 0007 Scheduled catalogue updates

Status: proposed

## Context

A pinned archive lets a build reproduce the rules that passed verification. Following a moving upstream branch at Worker build time would also change authentication behavior without review.

## Decision

Resolve the two default branches daily and on manual dispatch. Compile and compare the old and new catalogues in a read-only job. Publish only the new lock, using one dedicated branch and a single open PR. The branch preserves earlier candidate commits. A draft or a human commit suspends automation.

Run the existing verification workflow against the candidate SHA explicitly. A push made with the repository token does not reliably trigger another Actions workflow. Require the corresponding Workers Builds check, a clean PR and matching base and head before merging. The merge API pins the head only. An active strict required preview rule on main prevents a stale base at merge time. The automation must not have bypass rights. Hold removals, local overrides in conflict, incompatible definitions and changes to the handling of existing credentials for review.

## Consequences

Routine compatible changes require no operator. A failed download leaves the deployed lock alone. An incompatible candidate stays in review. The hosted GitHub runner received HTTP 403 from the production origin. The candidate build must match the planned digest. Workers Builds verifies the deployed directory against its own build digest and checks the Worker health endpoint. The workflow checks the Cloudflare result for the exact merge commit. Recovery remains a reviewed revert of the lock. Live availability of individual sites still depends on their operators and on the deployment's credentials and routes.
