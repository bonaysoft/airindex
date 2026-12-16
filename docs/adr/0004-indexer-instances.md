# 0004 Saved indexers

Status: proposed

## Context
A single platform key cannot distinguish two accounts or exits for the same recording. Older installations searched three platforms even with no saved credentials.

## Decision
A definition describes an adapter and its capabilities. Each saved instance has an independent account, exit, name and lifecycle. Music definitions supply catalogue search and playback. Site definitions have a separate search interface. There are no registered sites yet.

New installations run the updated baseline, which marks them with a constant view. Databases that already applied the old baseline lack this marker, even if they never saved an account. Migration 0003 gives those databases all three previously implicit instances. Their IDs remain the provider keys so credential encryption scopes, existing links and GUIDs keep working. The migration retires the copied credentials in the old table. Replaying it cannot replace an edited instance or a deletion tombstone.

## Consequences
New IDs are UUIDv7. The Torznab source filter still selects a platform and also accepts an instance UUID. The indexer parameter selects exactly one ID, including a migrated ID. The source attribute describes the platform and the indexer attribute identifies the instance. The GUID uses the instance ID.

A draft login is encrypted and bound to a platform and exit. A successful catalogue probe issues a ten-minute encrypted receipt containing the complete proposed instance. Saving consumes its unique ID. Neither polling nor testing writes a row. Account and status changes rotate the grant generation. Exit changes rotate the network revision. Download checks both before accessing the provider.
