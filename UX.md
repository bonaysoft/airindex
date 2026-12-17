# Console interactions

The console has five pages in a fixed order: Overview, Indexers, Search, Clients and Settings. Each is a link with its state in the URL, so reload, back and shared links land on the same view, including the indexer filter, the open indexer and the search query.

Overview is the home page. While no enabled indexer or no client key exists, it lists the three setup steps, each linking to where it is done. It always lists the enabled indexers that cannot search right now with the one action that fixes each, and shows the Torznab address.

Indexers is one list for music platforms and trackers, filtered by type (music, public, private) and name. Every row shows the indexer's state in words beside a coloured dot, its account and its exit, and has its own switch. The switch takes effect at once without a confirmation, because turning an indexer back on restores it. Everything else about an indexer, its name, exit, account, a test search and deletion, opens in one dialog from the row. Add opens separate views for public BT trackers, private PT trackers and music platforms. Public trackers put recommendations first. The administrator selects sites across searches and enables them together. Each new site must pass its own search. A failed site stays selected for retry or manual setup. A saved tracker opens its settings, even when disabled. Existing instances on different exits are preserved.

Private trackers open the appropriate sign-in or credential flow. Music separates CookieCloud platforms from manual ones. Supported platforms receive sessions only through CookieCloud. The remaining platforms offer manual setup with the credentials each requires. Existing accounts appear under their platform and open their own settings.

Search queries every enabled indexer, or one chosen indexer, and shows music and torrent results in one list, told apart by icon and by what each row offers. Quality applies to music results only and appears only when a music indexer is in scope.

Clients keeps the Torznab address visible, shows what each common media client enters, and lists access keys by ID and creation time. A new key is shown only in its creation dialog.

Settings holds browser sync keys, the available network exits and the signed-in account. A new sync key's password is shown only in its creation dialog.

A destructive action, deleting an indexer, disconnecting an account, revoking a client key or removing a sync key, asks for confirmation in a dialog that names the item and says what clients lose. Errors appear where the action was taken. An account that is not the administrator sees a page that says so and offers to sign in with another account.

User-facing text is Simplified Chinese and names no internal identifier other than an indexer's ID in its dialog.
