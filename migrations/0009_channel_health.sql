ALTER TABLE indexers ADD COLUMN channel_checked_at INTEGER;
CREATE TRIGGER reset_channel_health AFTER UPDATE OF revision, generation ON indexers
WHEN OLD.revision <> NEW.revision OR OLD.generation <> NEW.generation
BEGIN
  UPDATE indexers SET channel_checked_at=NULL WHERE id=NEW.id AND channel_checked_at IS NOT NULL;
END;
