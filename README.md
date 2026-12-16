# Air Index

Air Index is a self-hosted Torznab indexer for Cloudflare Workers. Connect sources once in a web console and give each media client a key to search them through one endpoint.

**Available today** — Search NetEase Cloud Music, QQ Music and Kuwo and retrieve authorized audio through signed links.

**Planned next** — Jackett-style indexing for public BitTorrent trackers and private trackers (PT). Clients will be able to search across trackers and receive torrent files or magnet links. Tracker support is not available yet.

See the [product scope and roadmap](spec/README.md) and [architecture decisions](docs/adr/).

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
