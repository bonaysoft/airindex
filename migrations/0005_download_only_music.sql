UPDATE indexers
SET deleted_at = CAST(unixepoch('subsec') * 1000 AS INTEGER),
    updated_at = CAST(unixepoch('subsec') * 1000 AS INTEGER),
    credentials_encrypted = NULL,
    generation = lower(hex(randomblob(16))),
    revision = lower(hex(randomblob(16)))
WHERE deleted_at IS NULL
  AND platform IN (
    'kugou', 'migu', 'qianqian', 'bilibili', '5sing', 'streetvoice', 'bodian', 'soda', 'moov', 'jiosaavn',
    'joox', 'apple', 'spotify', 'deezer', 'qobuz', 'tidal', 'suno', 'youtube'
  );
