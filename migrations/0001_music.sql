CREATE TABLE sources (
  id TEXT PRIMARY KEY,
  ciphertext TEXT NOT NULL,
  generation TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE TABLE client_keys (
  id TEXT PRIMARY KEY,
  digest TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE UNIQUE INDEX keys_by_digest ON client_keys (digest) WHERE deleted_at IS NULL;

CREATE VIEW new_installation AS SELECT 1 AS fresh;
