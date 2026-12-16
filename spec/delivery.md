# Release checks · 2026-12-16

Baseline `d23d400`. The numbers below describe specific upstream responses and pinned definitions. Site availability, permissions and search rankings can change.

## Compatibility

| Source | Definitions | Parsed | Compiled versions | Distinct compatible sites | Live evidence |
| --- | ---: | ---: | ---: | ---: | --- |
| Jackett/Jackett `41885e31d1bb` | 592 | 592 | 592 | 592 | LinuxTracker HTML |
| Prowlarr/Indexers `84efb4528e41` | 587 | 587 | 587 | 586 | Internet Archive v11 JSON |
| Combined | 1,179 | 1,179 | 1,179 | 594 | 2 public, 0 private |

The directory groups 594 site IDs, retaining 585 alternate versions. The compiled versions comprise 166 public, 118 semi-private and 895 private definitions for 86, 60 and 448 sites respectively. Fifteen sites require a dedicated exit and twelve need an interactive approval. One requires both. Controlled responses exercise the pinned OurBits and 0dayfiles API definitions through Torznab and HDSky POST delivery. Testing requires a configured route when indicated. Saving still requires a successful probe. The [directory table](../README.md#cardigann-站点目录) counts each incompatible version once by its first unsupported operation.

[Music checks](../README.md#music-source-checks) cover 28 adapters against fixtures. At `3b2ad27`, 14 returned local live results and 15 returned preview results. Kugou succeeded only on preview (30). Migu, Bilibili audio and 5sing failed their preview probes (409). Ten lacked credentials. Of the 15, three refused anonymous retrieval, eight offered no authorized file and four delivered complete files. Preview playback durations were 277.80 s (Audius), 249.72 s (ccMixter), 60.696 s (Commons) and 172.02 s (OpenGameArt). Byte counts matched the local table.

## Client evidence

- Public preview at `e16f026` delivered a LinuxTracker magnet and a 2,282-byte Internet Archive torrent. Deleting the instances invalidated links (410).
- An isolated cloud check at `6ffe351` used three instances on two controlled exits with form and Cookie sessions. Expired and revoked tickets returned 410, mismatched credentials 401 and a cross-origin redirect 502 with no outbound follow. This exercised session handling without external PT credentials.
- In an independent cloud check at `0c1ab7e`, Python `torznab 0.2.1` searched Ubuntu across LinuxTracker (25 releases) and a controlled private tracker (one). `libtorrent 2.1.3` parsed the public magnet and signed private torrent without starting a transfer. Four episode matches paged consistently. Audio matched byte for byte. One timeout left other results available, total failure returned 502 and key revocation returned 401.

## Repeat the checks

1. With Node 24 and pnpm 10, run `pnpm install --frozen-lockfile`, `pnpm verify`, then `pnpm contract && git diff --exit-code -- docs/index-protocol.json`. The build checks both pinned archives. Compare the full revisions and digests in `/cardigann.json`. Run `pnpm exec vitest run -t 'delivery/|indexers/upgrade|torznab/|private-trackers/'` for the focused tests after the build.
2. Use isolated data. The Worker tests run the migrations in memory with controlled upstreams. A fresh installation starts empty. A pre-indexer database without the fresh-install marker retains the client key and the IDs `netease`, `qqmusic` and `kuwo` after migration 0003. Check the existing encrypted account and exit, repeat migration and verify that deleted entries stay deleted. New instances receive their own IDs.
3. On a test deployment, at desktop width and 375 px, check the directory, test before saving, rename and toggle an instance, and check that management and result actions fit. Use Direct for public sites. Use only authorized test accounts and controlled exits for private checks. Verify the selected account and exit after editing.
4. Create a disposable key. Follow the [client setup](../README.md#client-setup) to check caps, search Ubuntu, filter by category 4020, then search Big Buck Bunny in 2000. With a controlled private result, parse the magnet with `libtorrent.parse_magnet_uri` and the signed file with `libtorrent.torrent_info`. Keep the client out of a download session. Search OpenGameArt for love, follow the audio enclosure without the key and compare its length and playback duration.
5. Revoke the key and expect 401 on caps. Remove only the instances created for this run, confirm old links return 410 and compare the remaining list with the starting list. Discard temporary files and callbacks. Keep credentials, signed URLs, raw torrents and upstream rules out of reports.
