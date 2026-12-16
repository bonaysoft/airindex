## Handbook

Types: cf-workers
Stage: development
Facts: Workers project, pnpm
Preview: Workers Builds runs pnpm run preview for non-main branches with a shared preview D1. Production is https://airindex.tftt.cc.
Exceptions: openapi@4, r-54c382 and r-bc92eb. Torznab clients depend on /api and /dl/{token} and their existing error shapes. Only the first music client uses the legacy version segment, import action, non-paginated search, POST response status and JSON error conventions in docs/index-protocol.json. Its 413 response lacks Request-Id and its 401 lacks a challenge. Remove those temporary exceptions with bonaysoft/airindex#4 when bonaysoft/airtrove#694 has switched the client. The generator rejects new operations in this compatibility contract.
