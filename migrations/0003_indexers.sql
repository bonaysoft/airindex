CREATE VIEW IF NOT EXISTS new_installation AS SELECT 0 AS fresh;
CREATE TABLE IF NOT EXISTS indexers (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('enabled','disabled')),
  credentials_encrypted TEXT,
  generation TEXT NOT NULL,
  exit_name TEXT NOT NULL,
  revision TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
WITH platforms(id,name,position) AS (
  VALUES ('netease','网易云音乐',1),('qqmusic','QQ 音乐',2),('kuwo','酷我音乐',3)
)
INSERT OR IGNORE INTO indexers(id,platform,name,status,credentials_encrypted,generation,exit_name,revision,created_at,updated_at,deleted_at)
SELECT p.id,p.id,p.name,'enabled',s.ciphertext,coalesce(s.generation,'public'),
       coalesce(e.exit_name,'direct'),coalesce(e.revision,'direct'),
       unixepoch()*1000+p.position,unixepoch()*1000+p.position,NULL
FROM platforms p
LEFT JOIN sources s ON s.id=p.id AND s.deleted_at IS NULL
LEFT JOIN source_exits e ON e.id=p.id AND e.deleted_at IS NULL
WHERE (SELECT fresh FROM new_installation)=0;

UPDATE sources
SET ciphertext='',deleted_at=unixepoch()*1000,updated_at=unixepoch()*1000
WHERE deleted_at IS NULL AND EXISTS (
  SELECT 1 FROM indexers i WHERE i.id=sources.id AND i.credentials_encrypted=sources.ciphertext
);
