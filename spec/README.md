# Product scope

Air Index is a self-hosted Torznab indexer for people who run their own media services. An administrator tests and saves individual sources, chooses network exits, signs in to sites through browser sync or by hand and issues client keys. Clients discover enabled capabilities, search across instances or select one, and collect authorized releases. Air Index works independently of AirTrove and AirMeta.

## What clients can collect

- **Music.** The console lists 13 providers, each able to deliver a full recording. Migu, Qianqian and 5sing need a network exit in mainland China. A result the account may not retrieve has no enclosure. Only releases with an enclosure reach Torznab. NetEase and QQ Music offer a recording only at the qualities the connected account may retrieve. NetEase, QQ Music and Kuwo check the account's rights again at retrieval. See the [individual access checks](../README.md#music-source-checks).
- **Public trackers.** The pinned Jackett and Prowlarr definitions cover the public sites listed in the [current inventory](../trackers.lock.json). LinuxTracker and Internet Archive have delivered a magnet and a torrent respectively in live checks. Public HTTPS trackers use Direct. HTTP, local and I2P origins require a site-specific exit.
- **Private trackers.** The [current inventory](../trackers.lock.json) counts private and semi-private sites separately. Controlled responses cover Cookie, form, GET and POST authentication and signed torrent delivery. No external private account was tested. Sessions stay on the server.
- **Client handoff.** Search supports category filters, movies, TV episodes and music. A client can compare size, date and peer counts when supplied. The downloader handles transfers and queues. Library management and metadata matching are outside the indexer's scope.

See the [release checks](delivery.md) for versions, migration behavior, client evidence and reproduction steps.
