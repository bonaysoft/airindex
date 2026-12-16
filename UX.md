# Console interactions

The console has five pages in a fixed order: Overview, Indexers, Search, Clients and Settings. Each is a link with its state in the URL, so reload, back and shared links land on the same view, including the indexer filter, the open indexer and the search query.

Overview is the home page. While no enabled indexer or no client key exists, it lists the three setup steps, each linking to where it is done. It always lists the enabled indexers that cannot search right now with the one action that fixes each, and shows the Torznab address.

Indexers is one list for music platforms and trackers, filtered by type (music, public, private) and name. Every row shows the indexer's state in words beside a coloured dot, its account and its exit, and has its own switch. The switch takes effect at once without a confirmation, because turning an indexer back on restores it. Everything else about an indexer, its name, exit, account, a test search and deletion, opens in one dialog from the row. Add opens the directory of every site and platform, searched by name and filtered by type. A site that signs in through browser sync offers a link to its own sign-in page; any other site offers Add, or the reason it cannot be added. Adding asks for a name, an exit and each credential the site names, and Test unlocks Save for that configuration only. Saving opens the new indexer's dialog.

Search queries every enabled indexer, or one chosen indexer, and shows music and torrent results in one list, told apart by icon and by what each row offers. Quality applies to music results only and appears only when a music indexer is in scope.

Clients keeps the Torznab address visible, shows what each common media client enters, and lists access keys by ID and creation time. A new key is shown only in its creation dialog.

Settings holds browser sync keys, the available network exits and the signed-in account. A new sync key's password is shown only in its creation dialog.

A destructive action, deleting an indexer, disconnecting an account, revoking a client key or removing a sync key, asks for confirmation in a dialog that names the item and says what clients lose. Errors appear where the action was taken. An account that is not the administrator sees a page that says so and offers to sign in with another account.

User-facing text is Simplified Chinese and names no internal identifier other than an indexer's ID in its dialog.
