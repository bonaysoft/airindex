CREATE TABLE source_exits (
  id TEXT PRIMARY KEY,
  exit_name TEXT NOT NULL,
  revision TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
