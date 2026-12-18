ALTER TABLE client_keys ADD COLUMN protocols TEXT NOT NULL DEFAULT 'torrent,http'
  CHECK (protocols IN ('torrent','http','cloudshare','torrent,http','torrent,cloudshare','http,cloudshare','torrent,http,cloudshare'));
