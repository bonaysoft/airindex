# Air Index

Air Index is a self-hosted Torznab indexer for Cloudflare Workers. Connect sources once in a web console and give each media client a key to search them through one endpoint.

**Available today** — Choose from 28 music catalogues and retrieve authorized recordings through signed links. See the [per-source checks](#music-source-checks) for access requirements and current limitations.

Public BitTorrent trackers support Torznab search, magnet links and torrent delivery. Of 594 site IDs, 81 public, 53 semi-private and 430 private sites have compatible rules. Live checks covered two public sites. Form and Cookie sessions were exercised on controlled private trackers.

See the [product scope](spec/README.md), [release evidence and reproduction steps](spec/delivery.md) and [architecture decisions](docs/adr/).

Distributed under AGPL-3.0. Includes starter files from saas-web-starter (see LICENSE.starter) and music adapters from bonaysoft/airtrove.

## Client setup

In the administrator console, connect the desired accounts and create a separate access key for each client. Use the Torznab URL shown in the console. Send the key as a Bearer token or in the Torznab apikey parameter. Do not forward the key when following an enclosure.

- GET `/api?t=caps` lists available searches, parameters and categories for enabled instances. Append `indexer=<instance-id>` to scope discovery or a search to one instance.
- GET `/api?t=search&q=Ubuntu` searches across public trackers, connected private trackers and music. Use `cat=4000,5000` for PC and TV or a specific subcategory such as `4020`. Use `t=music` for recordings only.
- GET `/api?t=movie&q=Big%20Buck%20Bunny` restricts results to movie categories. GET `/api?t=tvsearch&q=Example&season=2&ep=3` matches TV titles such as `Example.S02E03` and `Example 2x03`. Season and episode are optional. Filters apply before `offset` and `limit` (default 100, maximum 300). Pages interleave instances in creation order and preserve each upstream ranking for unchanged results.
- A torrent link returns a torrent file or redirects to a magnet URI. Clients can read the public `magneturl` directly. Private downloads use a short-lived signed link. Audio enclosures use their audio MIME type. Air Index does not manage a download queue.
- Partial results identify failed instances in `X-Failed-Sources`. If every selected source fails, the request fails. Revoking a key blocks new requests to `/api`.
- GET `/api?t=music&q=晴天` searches enabled instances. Add `source=qqmusic`, `source=kuwo` or `source=netease` to narrow the search. A bare numeric ID selects NetEase. Use a provider prefix for exact lookup, e.g. `q=kuwo:track:51685512`.
- Each RSS item describes a requested quality. The GUID is `source:track:id:quality`. Set `quality=standard` to ask for a single rendition per recording. Kuwo supports standard only. NetEase and QQ Music list a recording only at the qualities the connected account may retrieve, checked during the search. A QQ Music instance without an account lists no releases. Kuwo decides availability at download time, and every provider checks again then. Pagination uses offset and limit over the current result set.
- Follow the signed `/dl/{token}` enclosure within 15 minutes. Treat it as private. A disconnected account invalidates its tickets.

See the [OpenAPI description](docs/index-protocol.json). The former library RPCs and bridge key have been removed. Fresh installations start empty. Upgrading preserves existing client keys, accounts, network exits and the original instance IDs `netease`, `qqmusic` and `kuwo`. Use the ID shown in Manage for each new instance.

## Catalogue references

QQ Music uses the existing desktop client and the public song suggestion format used by [QQMusicApi](https://github.com/jsososo/QQMusicApi). Kuwo uses the public catalogue parameters used by [LX Music](https://github.com/lyswhut/lx-music-desktop). These lookups run directly in the Worker.

## Music source checks

Each saved instance has its own login, network exit and recording IDs. The console also shows catalogue-only results. These have no signed link and produce no Torznab release. For the new providers only an explicit download or licensed original is eligible. The server checks the host at every redirect, file signature, media type and byte count on the selected exit. An original is streamed unchanged with its existing tags. MP3 and Ogg use the standard tier, WAV and FLAC the lossless tier. The feed labels the actual format. NetEase and QQ Music read the account's rights during the search and list only what it may retrieve. All three original providers authorize again at retrieval time.

For an account import, supply a JSON object using the exact fields below. Tokens and cookies belong to the operator and are never shared between instances. The [musicdl source list](https://github.com/CharlesPikachu/musicdl/tree/e204b2e/musicdl/modules/sources) informed the choice of catalogues. The adapters do not use third-party unlock services.

### Local Worker with live upstreams, 2026-12-16

These are observations from a local D1 installation, not preview or production certification. Each row used the console's test endpoint, then save and search when the test passed. Queries were 晴天 for the first three, free download for Audius, piano for Commons and love elsewhere. Counts are returned recordings. A missing credential stopped the test before a live request. No paid account, region override or DRM decryption was used.

| Platform | Search and credentials | Quality and download evidence |
| --- | --- | --- |
| NetEase | 30, anonymous | Standard, exhigh, lossless and hires returned 409 on the first result |
| QQ Music | 4, anonymous | Same four refusals, account needed |
| Kuwo | 12, anonymous | Standard returned 409, account needed |
| Kugou | songsearch.kugou.com returned an empty list, test 502 | Blocked, no file grant |
| Migu | c.musicapp.migu.cn returned success without songResultData, test 409 | Blocked, no file grant |
| Qianqian | appid, secret missing, 409 | Signed catalogue pending, no download grant |
| Bilibili audio | Music category on api.bilibili.com returned HTTP 412 to the adapter | Blocked, video pages excluded |
| 5sing | TLS hostname mismatch on search.5sing.kugou.com, test 502 | Blocked, no insecure retry |
| StreetVoice | 10 public song pages | Catalogue only, no download authorization |
| Bodian | uid, token missing, 409 | Catalogue pending, no download grant |
| Soda | cookie missing, 409 | Catalogue pending, no encrypted playback |
| MOOV | 30 audio results | HD/LL playback labels do not grant downloads |
| Audius | 30, ungated downloadable tracks only | PWJAa3X, standard MP3, 11,118,676 bytes, 277.84 s vs 277 s |
| Jamendo | clientId missing, 409 | Pending [download permission](https://developer.jamendo.com/v3.0/tracks) and file check |
| ccMixter | 1 licensed file matched the detail response | 71334, standard MP3, 5,999,011 bytes, 249.76 s vs 250 s |
| Free Music Archive | 20 anonymous results, optional cookie | Public download redirects to login, signed-in download pending |
| Wikimedia Commons | 5 results, original audio and license required | 166673777, lossless WAV, 11,653,710 bytes, 60.696 s vs 60.696 s. Earlier request hit 429 |
| OpenGameArt | 5 detail pages, original files only | love-theme, standard Ogg Vorbis, 2,850,096 bytes, 172.01 s. No catalogue duration |
| SoundCloud | token missing, 409 | Pending playable and downloadable flags plus download endpoint |
| Apple Music | 29 iTunes catalogue entries | Preview URLs excluded |
| Spotify | token missing, 409 | Catalogue pending, no playback export |
| Deezer | 25 results | Previews excluded |
| Qobuz | appId missing, 409 | Catalogue pending, no purchase grant |
| TIDAL | token, countryCode missing, 409 | Catalogue pending, no DRM export |
| JioSaavn | 30 results | Encrypted playback excluded |
| JOOX | 30 results | No original download authorization |
| Suno | token missing, 409 | Catalogue pending, clip playback excluded |
| YouTube | apiKey missing, 409 | Data API music category pending, video URLs excluded |

For each successful download the local Worker returned HTTP 200 through the signed file route. The complete response length matched Content-Length and music-metadata parsed the codec and duration. Fixture tests cover all 28 catalogue shapes and isolated exits. They do not establish live access for blocked rows.

## Network exits

默认情况下，音源通过 Direct 使用 Cloudflare Worker 的直连网络。也可以为不同音源分配不同的 Cloudflare Tunnel。网络选择和登录状态分开保存，重新扫码不会覆盖出口。

### 连接自己的网络

1. 在目标网络的主机上安装并运行 [cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/)。按 Cloudflare 控制台指引创建或选择同一账户下的隧道，确认连接正常。只需要出站连接，无须为它发布公共主机名或另装代理。
2. 在生产构建环境添加 `MUSIC_TUNNELS`。值是 JSON 对象，键是出口别名，值是 Tunnel UUID。别名以小写英文字母开头，最多 32 位，可以使用小写字母、数字和下划线。`direct` 是保留名称。切勿填入隧道令牌。多条隧道可以同时绑定。
3. 按正常流程重新部署。部署身份需要 [Workers VPC 的 Connectivity Directory Admin 权限](https://developers.cloudflare.com/workers-vpc/configuration/vpc-networks/)。在本地部署时可使用下面的命令，先把示例 UUID 换成实际值。

```sh
export MUSIC_TUNNELS='{"home":"550e8400-e29b-41d4-a716-446655440000"}'
pnpm build
pnpm run deploy
```

若自动部署令牌没有新建隧道绑定的权限，先用有权限的身份按上面的步骤完成一次生产部署。随后将生产构建变量改成 `MUSIC_TUNNELS='{"home":"inherit"}'`（在控制台只填 JSON 对象）。后续部署会沿用既有绑定，不需要在构建环境保存隧道 UUID。新增或替换绑定仍需一次有权限的部署。

预览环境只读取 `PREVIEW_MUSIC_TUNNELS`。默认不向预览分支开放生产网络。仅将可信代码绑定到自己的隧道，VPC 网络绑定能访问隧道所在的网络。

### 选择和验证

进入控制台「网络出口」，测试 Direct 和隧道。测试通过固定的 Cloudflare trace 地址读取地区和节点，不保存 IP。然后为音源选择出口并保存。用一次真实搜索和一次授权下载确认音源可用。地区和节点只说明测试请求的路径，不能保证曲目有授权。

同一音源的服务端登录请求、搜索、文件授权、音频完整性检查和音频下载使用同一出口。用户设备上的扫码操作仍然经过设备自己的网络。切换出口后请重新搜索，正在登录时请重新获取二维码。既有下载链接不会被重定向到另一个网络。

若隧道离线或绑定消失，受影响的请求会失败，其他音源可以继续搜索。需要恢复直连时，请在控制台明确选择 Direct 并保存。删除或更换一条隧道前，先将使用它的音源切换到其他出口。请为新隧道使用新别名。

### Cardigann 站点目录

在「索引器 → 添加索引器」选择「站点」，按名称、ID 或访问方式筛选。展开站点可查看所选版本和其他来源。选择可添加的来源版本，用该站收录的公开授权资源名称测试，成功后保存。公开站点只走公网直连，不接受账号或隧道。原有音乐索引器仍可独立配置。

私有和半私有站点按定义显示表单、Cookie、API Key 或 Passkey。遇到图片验证码或跨域登录，请先在站点手动登录，再提交本站 Cookie。仅使用已获授权的账号和资源。选择可信出口，填写所选版本要求的字段，测试通过后保存。站点会话及查询所需的密钥加密保存，表单密码和动态验证码不保存。登录过期时在「管理」中重新连接。搜索和取种沿用该实例的出口，隧道不可用时不会改走直连。私有结果不返回站点详情链接或磁链。取种链接 15 分钟后过期，断开、换号、切换出口、停用或删除后旧链接失效。请妥善保管链接和取得的种子文件，文件本身可能含账号专属的 tracker 地址。

每个实例运行 `pnpm build` 时从 GitHub 下载两个固定提交的归档，校验 SHA-256、定义数量和 YAML 结构。仅将目录元数据发布为静态文件 `/cardigann.json`，其中包含各来源的完整提交、文件路径和校验值。公开认证字段名，不会发布 YAML、请求模板或凭据值。相同 ID 优先选 Jackett，同源优先选较高的数字版本，最后按路径升序选取。重复数为文件数减去唯一 ID 数。每份定义只统计首个不兼容原因，展开版本可查看具体原因。

| 来源 | 提交前缀 | 文件 | 源内重复 | 规则兼容 | 缺登录 | 缺下载 | 缺搜索 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Jackett/Jackett | 41885e31d1bb | 592 | 0 | 562 | 4 | 13 | 13 |
| Prowlarr/Indexers | 84efb4528e41 | 587 | 1 | 558 | 4 | 13 | 12 |

594 个站点中有 564 个至少有一个版本可以测试。其余 30 个涉及非 HTTPS 或本地地址、访客验证、仅返回私有磁链，或要求取种前自动致谢、评论或重新提交密码。服务不会替账号执行这些操作。

搜索结果按站点规则显示免费、半价及上传倍率。Torznab 用 `downloadvolumefactor` 和 `uploadvolumefactor` 返回倍率，缺失的倍率不作推断。

规则兼容数表示固定版本能编译成受限规则，站点在线状态以实例测试为准。Worker 单独打包规则，按定义请求搜索页并在取件时解析详情。仅允许同源 HTTPS，Internet Archive 取种还允许其编号镜像的种子路径。搜索页上限 2 MiB，v1 种子上限 4 MiB。客户端使用 `t=search`、`cat`（逗号分隔的 Torznab 分类）、`offset` 和 `limit` 在定义返回的页面中查询。种子链接有效期 15 分钟，磁力链接通过 `magneturl` 或 302 返回。站点未提供的数据和固定占位人数不计入结果。

合并后共 594 个站点，585 份重复。更新时在 `scripts/catalog.mjs` 同时修改提交、核实过的归档 SHA-256 和文件数，运行 `node scripts/catalog.mjs` 核对统计后再构建。任一来源失败都会在替换旧目录前终止。若 GitHub 重新打包使校验改变，先核实提交和内容再更新校验值。

本地运行 `node scripts/catalog.mjs rollback && cp artifacts/cardigann.json dist/` 可将已有构建恢复至上一次不同的目录。干净构建环境没有本地备份，需还原上一次的固定版本配置并重新构建。目录更新和回滚不访问 D1，不会改动已保存的实例。
