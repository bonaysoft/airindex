# Product scope

Air Index is a self-hosted indexer for people who run their own media services. Its goal is to bring music providers, public BitTorrent trackers and private trackers (PT) behind one Torznab endpoint. An administrator manages sources, credentials, network exits and client keys in a web console. Any compatible client can search for releases and follow the links returned by the indexer.

The indexer handles source-specific search and access. A client or downloader chooses a release, performs the transfer and manages the library. The indexer does not run a BitTorrent client, manage download queues or match files against a metadata service. It must work independently of AirTrove and AirMeta.

## Roadmap

1. **Music — available.** Search NetEase Cloud Music, QQ Music and Kuwo. Each result identifies a track and quality and provides a short-lived audio link subject to the account's access rights.
2. **BitTorrent and PT — planned.** Provide the core Jackett workflow. An administrator can add and test a tracker, configure its login and select a network exit. Clients can search one or multiple trackers, filter by category and compare releases by size, publication time, seeders and leechers. Each result offers a torrent file or magnet link when the tracker provides one. A private tracker's session stays on the server.

The endpoint must advertise only implemented capabilities. The first tracker milestone is a search from a Torznab client across a public and an authenticated private tracker, followed by a successful handoff to a BitTorrent client.
