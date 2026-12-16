# Air Index

Self-hosted resource index for Cloudflare Workers. See [the product scope](spec/README.md) and [architecture decisions](docs/adr/).

Distributed under AGPL-3.0. Includes starter files from saas-web-starter (see LICENSE.starter) and music adapters from bonaysoft/airtrove.

## Client setup

In the administrator console, connect the desired accounts and create a separate access key for each client. Use the Torznab URL shown in the console. Send the key as a Bearer token or in the Torznab apikey parameter. Do not forward the key when following an enclosure.

- GET `/api?t=caps` lists supported parameters and the Audio category.
- GET `/api?t=music&q=晴天` combines NetEase, QQ Music and Kuwo. Add `source=qqmusic`, `source=kuwo` or `source=netease` to narrow the search. A bare numeric ID selects NetEase. Use a provider prefix for exact lookup, e.g. `q=kuwo:track:51685512`.
- Each RSS item describes a requested quality. The GUID is `source:track:id:quality`. Set `quality=standard` to ask for a single rendition per recording. Kuwo supports standard only. The provider decides availability at download time. Pagination uses offset and limit over the current result set.
- Follow the signed `/dl/{token}` enclosure within 15 minutes. Treat it as private. A disconnected account invalidates its tickets.

See the [OpenAPI description](docs/index-protocol.json). The former library RPCs and bridge key have been removed. Existing client keys issued in the console remain valid.

## Catalogue references

QQ Music uses the existing desktop client and the public song suggestion format used by [QQMusicApi](https://github.com/jsososo/QQMusicApi). Kuwo uses the public catalogue parameters used by [LX Music](https://github.com/lyswhut/lx-music-desktop). These lookups run directly in the Worker.
