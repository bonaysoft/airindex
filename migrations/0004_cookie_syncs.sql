CREATE TABLE cookie_syncs (
  id TEXT PRIMARY KEY,
  password_encrypted TEXT NOT NULL,
  exit_name TEXT NOT NULL,
  payload_encrypted TEXT,
  crypto_type TEXT CHECK (crypto_type IN ('legacy','aes-128-cbc-fixed')),
  synced_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
ALTER TABLE indexers ADD COLUMN cookie_sync_id TEXT REFERENCES cookie_syncs(id) ON DELETE SET NULL;
-- serves: the one live indexer a sync manages for each platform
CREATE UNIQUE INDEX indexers_by_cookie_sync ON indexers (cookie_sync_id, platform)
  WHERE deleted_at IS NULL AND cookie_sync_id IS NOT NULL;
