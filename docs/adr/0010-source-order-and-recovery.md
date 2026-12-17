# 0010 Select and pause sources at the service that contacts them

Status: Accepted

## Context

A client knows whether a release is acceptable. Only the index knows which upstream instances serve the requested release and when an individual site fails.

## Decision

Keep the client continuation contract from ADR 0009. Group eligible sources by delivery and specialization before slicing batches. Keep recovering sources in their original slots so that a failed batch cannot move a later source behind the cursor. Persist failure counts and retry times on each instance and claim an expired retry atomically. Use the next real query as the probe.

## Consequences

A client can stop before the next class of sources. Independent Workers share backoff without polling every tracker. A process-local timer would allow simultaneous probes and forget outages on restart. Changing a connection clears its failure state.
