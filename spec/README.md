# Product scope

NabMux is a self-hosted, unified Torznab indexer for people who run their own media services. One endpoint lets every media client, such as Lidarr, Sonarr, Radarr or Prowlarr, search music platforms, public BitTorrent trackers and private trackers together, and collect the recordings, torrents and magnets the administrator's accounts may retrieve. It runs on Cloudflare Workers and works independently of AirTrove and AirMeta.

Music platforms and trackers are the same thing to the administrator: an indexer. Each indexer has a name, an on/off switch, a network exit and, where its site needs one, an account. The administrator adds indexers, signs in to sites through browser sync or by entering the credentials a site names, turns indexers on and off, chooses exits and issues one key per client. The console opens on an overview of what is left to set up and which enabled indexers cannot search right now.

## What clients can collect

- **Music.** 13 providers, each able to deliver a full recording. Migu, Qianqian, 5sing and NetEase need a network exit in mainland China; NetEase recordings then download straight from its CDN. A result the account may not retrieve has no enclosure and never reaches Torznab. NetEase and QQ Music offer a recording only at the qualities the connected account may retrieve, and NetEase, QQ Music and Kuwo check the account's rights again at retrieval. See the [individual access checks](delivery.md#music-source-checks).
- **Public trackers.** The pinned Jackett and Prowlarr definitions cover the public sites in the [current inventory](../trackers.lock.json). Public HTTPS trackers use Direct. HTTP, local and I2P origins require a site-specific exit.
- **Private trackers.** The same inventory counts private and semi-private sites. Sessions and credentials stay on the server.
- **Client handoff.** Search supports category filters, movies, TV episodes and music. A client can compare size, date and peer counts when the site supplies them.

## What it does not do

- It does not download. Transfers and queues belong to the client's downloader.
- It does not manage a library or match metadata.
- It does not keep sessions alive on its own. A site signed in through browser sync stays signed in only while the browser keeps syncing.
- It serves one administrator. The administrator username identifies the only operator. Password and OIDC sign-in are independent options. The OIDC subject must exactly match that username. Until configured, the console is locked. Other accounts cannot manage it, and clients can only search and collect.

See the [release checks](delivery.md) for versions, migration behavior, client evidence and reproduction steps.
