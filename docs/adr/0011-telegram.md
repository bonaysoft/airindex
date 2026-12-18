# 0011 Public channel results on Torznab

Status: accepted

## Context

A public Telegram post can point to a magnet or to files shared on a cloud drive. A torrent client cannot download a share page as a torrent.

## Decision

Each public channel is an independent indexer. Saving it requires only a valid username and configured exit. Channel reachability is measured separately from share verification. NabMux queries the public channel on demand through its configured exit. Client keys select delivery protocols. Existing keys retain torrent and HTTP delivery. Share delivery requires explicit opt-in. Capabilities, batched search and exact indexer selection use the same key restrictions.

A share uses the existing Torznab item with a stable provider and share ID as its GUID, the public page in link, and protocol, provider and optional passcode attributes. A magnet uses torrent delivery with magneturl. Results are deduplicated within a response before pagination. A client combining batches deduplicates by GUID.

## Consequences

A share is a discovery result. NabMux confirms a readable, nonempty public root listing at search time. Only the receiving client checks access with the destination account, inspects the file tree and transfers selected files. NabMux never requests those credentials. Channel markup and search coverage are upstream dependencies. A missing channel or an unexpected page is reported as a source failure.
