CREATE TABLE indexer_approvals (
  id TEXT PRIMARY KEY NOT NULL,
  indexer_id TEXT NOT NULL REFERENCES indexers(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE INDEX indexer_approvals_created ON indexer_approvals(created_at);
CREATE TRIGGER expire_indexer_approvals AFTER INSERT ON indexer_approvals
BEGIN
  DELETE FROM indexer_approvals WHERE created_at < NEW.created_at - 86400000;
END;
