ALTER TABLE indexers ADD COLUMN search_failures INTEGER NOT NULL DEFAULT 0;
ALTER TABLE indexers ADD COLUMN retry_at INTEGER NOT NULL DEFAULT 0;
CREATE TRIGGER reset_source_recovery AFTER UPDATE OF revision, generation, credentials_encrypted ON indexers
WHEN OLD.revision <> NEW.revision OR OLD.generation <> NEW.generation OR OLD.credentials_encrypted IS NOT NEW.credentials_encrypted
BEGIN
  UPDATE indexers SET search_failures=0, retry_at=0 WHERE id=NEW.id;
END;
