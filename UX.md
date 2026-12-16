# Console interactions

Search lists enabled indexers. With none available it links to indexer management and sends no search. A submitted query lives in the URL. Results replace the indexer summary, and clearing the query returns to that summary. Each download belongs to a single result.

Indexers lists saved instances separately, including disabled ones, and starts with browser sync. It shows the CookieCloud endpoint and the sync keys with their exit, last sync and managed indexer count. A new key's password is shown only in its creation dialog. Sites signed in through a key appear as enabled indexers after the next sync. Add opens a directory filtered by name and type that offers only sites that cannot sync. Choose a platform, name the instance, choose an exit and optionally sign in. Test unlocks Save for that configuration only. Closing before Save discards it.

Manage shows the stable ID and edits the name and enabled state. Disabling revokes existing links. Deletion requires a separate confirmation naming the instance and explaining the impact. An indexer managed by a sync key shows that key and its account comes from the browser. Connecting an account to another indexer opens a dialog with the methods that provider offers. Disconnecting an account or revoking a client key requires confirmation identifying the affected account or key and the impact on clients.

Clients keeps the endpoint visible and shows a new key only in its creation dialog. The list identifies existing keys by ID and creation time.
