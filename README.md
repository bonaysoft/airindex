# NabMux

[![Check](https://github.com/bonaysoft/nabmux/actions/workflows/check.yml/badge.svg)](https://github.com/bonaysoft/nabmux/actions/workflows/check.yml)
[![License](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

**一个 Torznab 地址，搜索音乐平台、公开 BT 站和私有 PT 站。**

NabMux 是运行在 Cloudflare Workers 上的自托管索引器。你只需在控制台接入一次数据源，Lidarr、Sonarr、Radarr 和 Prowlarr 就能各用一把密钥搜索这些来源。新增站点或更新登录凭据时，客户端配置保持不变。

[快速部署](#快速部署) · [首次搜索](#首次搜索) · [Torznab 接口](#torznab-接口) · [进阶配置](#进阶配置) · [参与贡献](#参与贡献)

## 支持哪些来源

| 来源 | 接入方式 | 客户端可获取的内容 |
| --- | --- | --- |
| 音乐平台 | 网易云音乐、QQ 音乐、酷我等，详见[音源实测](spec/delivery.md#music-source-checks) | 当前账号有权获取的完整音频，可按音质筛选 |
| 公开 BT 站 | 内置 Jackett 和 Prowlarr 的 Cardigann 站点定义 | 种子文件或磁力链接 |
| 私有 PT 站 | 浏览器同步或站点要求的凭据 | 限时取件链接、站点提供的免费或倍率信息 |
| 自建 Jackett / Prowlarr | 单个索引器的 Torznab API | 上游原生索引器返回的资源 |

NabMux 负责搜索和交付资源。下载队列由你的媒体客户端或下载器管理。请只接入你获准使用的账号和资源。

## 快速部署

准备 Node.js 24、pnpm 10、可使用 Workers 和 D1 的 Cloudflare 账号，以及支持授权码流程和 PKCE 的 OIDC 应用。

### 1. 获取代码

```sh
git clone https://github.com/bonaysoft/nabmux.git
cd nabmux
pnpm install --frozen-lockfile
```

### 2. 配置自己的实例

仓库中的 [wrangler.toml](wrangler.toml) 指向维护者的部署。发布前请替换以下配置。

| 配置 | 填写内容 |
| --- | --- |
| `name`、`routes` | 自己的 Worker 名和自定义域名，例如 `nabmux` 和 `index.example.org` |
| `d1_databases` | 在 Cloudflare 创建 D1，填入数据库名称和 ID，保留绑定名 `DB` |
| `preview_database_id`、`previews.d1_databases` | 使用独立的预览库。无需预览时移除预览 ID 和所有 `previews` 配置 |
| `OIDC_ISSUER`、`OIDC_CLIENT_ID` | 自己的 OIDC 签发者地址和客户端 ID。启用预览时同步更新预览配置 |

在 OIDC 应用中登记回调地址 `https://index.example.org/auth/callback`，域名换成你的实际域名。将以下两个值作为 Worker 密钥保存，切勿提交到仓库。

- `ADMIN_SUB` 为唯一管理员在该应用中的 OIDC `sub`。
- `MASTER_KEY` 用于加密账号和会话，至少 32 个字符。可用 `openssl rand -hex 32` 生成，请妥善备份。更换后将无法解密原有凭据。

### 3. 构建并发布

```sh
pnpm build
pnpm run deploy
```

构建会下载并校验[锁定版本的站点目录](trackers.lock.json)。发布脚本会先执行 D1 迁移，再发布 Worker。确认已配置密钥，打开你的域名，以管理员身份登录。

## 首次搜索

1. 在「索引器 › 添加索引器」选择一个公开 HTTPS 站点，保留默认出口 Direct。用该站收录的公开资源测试，成功后保存。
2. 在「搜索」输入同一关键词，确认结果来自刚添加的站点。控制台和客户端使用相同的搜索逻辑。
3. 在「客户端」为每个应用单独创建密钥，按页面提示复制 URL、API Path 和分类，在客户端执行连接测试。

| 客户端 | URL 示例 | API Path | 分类 |
| --- | --- | --- | --- |
| Lidarr | `https://index.example.org` | `/api` | `3000` 音频 |
| Sonarr | `https://index.example.org` | `/api` | `5000` 剧集 |
| Radarr | `https://index.example.org` | `/api` | `2000` 电影 |
| Prowlarr | `https://index.example.org` | `/api` | 全部 |

## Torznab 接口

将实例地址和客户端密钥分别设为环境变量 `NABMUX_URL` 和 `NABMUX_KEY`。先查看启用的能力，再试一次关键词搜索。

```sh
curl -fsS -H "Authorization: Bearer $NABMUX_KEY" "$NABMUX_URL/api?t=caps"
curl -fsS -H "Authorization: Bearer $NABMUX_KEY" "$NABMUX_URL/api?t=search&q=Ubuntu"
```

密钥用 Bearer 令牌或 `apikey` 参数传递。跟随下载链接时不要转发密钥。完整描述见 [OpenAPI 文档](docs/index-protocol.json)。

- `GET /api?t=caps` 列出启用的索引器支持的搜索、参数和分类。加 `indexer=<实例 ID>` 只看一个索引器。
- `GET /api?t=search&q=Ubuntu` 搜索全部索引器。`cat=4000,5000` 或 `cat=4020` 按分类筛选，`t=music` 只搜音乐。
- `GET /api?t=movie&q=...` 只返回电影分类。`GET /api?t=tvsearch&q=Example&season=2&ep=3` 匹配 `Example.S02E03`、`Example 2x03` 这类标题，季和集可省略。筛选先于分页，`limit` 默认 100，最大 300。各索引器的结果按创建顺序交替排列，保留各自上游的排序。
- 种子链接返回种子文件或重定向到磁力链接，公开结果也可直接读取 `magneturl`。私有站点和音频使用 15 分钟有效的签名链接 `/dl/{token}`，请当作私密链接对待。音频按实际格式标注 MIME 类型。NabMux 不管理下载队列。
- 音乐结果的 GUID 是 `source:track:id:quality`，每种音质一条。`quality=standard` 只要一种音质，`source=qqmusic` 等参数只搜一个平台，`q=kuwo:track:51685512` 按平台 ID 精确查找。账号无权取回的录音不会出现在 Torznab 结果里。
- 部分索引器失败时，响应头 `X-Failed-Sources` 列出它们。全部失败时请求失败。撤销密钥、停用或删除索引器、断开账号后，旧链接全部失效。

## 进阶配置

### 浏览器同步

需要浏览器会话的站点通过 [CookieCloud](https://github.com/easychen/CookieCloud) 登录，不在控制台里填表。在「设置 › 浏览器同步」创建同步密钥并选择它的网络出口，把服务器地址、UUID 和密码填进 CookieCloud 扩展，然后在这个浏览器里登录站点。每次同步会在密钥的出口上逐个验证会话，验证通过的站点成为启用的索引器。网易云音乐、QQ 音乐、酷我音乐、Free Music Archive 和使用 Cookie 或表单登录的私有站点走这条路。NabMux 不会主动续期会话，请保持浏览器登录并开启同步。设计见 [ADR 0008](docs/adr/0008-browser-sync-sign-in.md)。

<a name="network-exits"></a>

### 网络出口

默认使用 Direct。需要从家庭网络或指定地区访问时，可为每个索引器单独选择 Cloudflare Tunnel。

<details>
<summary>添加隧道、选择出口与排错</summary>

#### 连接自己的网络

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

#### 选择和验证

在「设置 › 网络出口」测试 Direct 和隧道。测试通过固定的 Cloudflare trace 地址读取地区和节点，不保存 IP。然后在每个索引器的设置里选择出口。用一次真实搜索和一次授权下载确认音源可用。地区和节点只说明测试请求的路径，不能保证曲目有授权。

同一音源的登录验证、搜索、文件授权、音频完整性检查和音频下载使用同一出口。浏览器里的登录经过浏览器自己的网络，会把会话绑定到 IP 的站点需要让同步密钥使用同一网络的隧道。切换出口后请重新搜索。既有下载链接不会被重定向到另一个网络。

若隧道离线或绑定消失，受影响的请求会失败，其他音源可以继续搜索。需要恢复直连时，请在控制台明确选择 Direct 并保存。删除或更换一条隧道前，先将使用它的音源切换到其他出口。请为新隧道使用新别名。

</details>

### Cardigann 站点目录

在「索引器 › 添加索引器」按名称搜索或按公开站、私有站筛选，用该站收录的公开授权资源名称测试，成功后保存。同一站点有多个来源版本时，自动选用可添加的那一个。公开 HTTPS 站点使用直连。音乐索引器仍可独立配置。

<details>
<summary>查看认证方式、兼容性和取件限制</summary>

私有和半私有站点按定义显示表单、Cookie、API Key 或 Passkey。遇到图片验证码或跨域登录，请先在站点手动登录，再提交本站 Cookie。仅使用已获授权的账号和资源。选择可信出口，填写所选版本要求的字段，测试通过后保存。站点会话及查询所需的密钥加密保存，表单密码和动态验证码不保存。登录过期时在索引器的设置里重新连接。搜索和取种沿用该实例的出口，隧道不可用时不会改走直连。私有结果不返回站点详情链接或磁链。取种链接 15 分钟后过期，断开、换号、切换出口、停用或删除后旧链接失效。请妥善保管链接和取得的种子文件，文件本身可能含账号专属的 tracker 地址。

运行 `pnpm build` 时从 GitHub 下载两个固定提交的归档，校验 SHA-256、定义数量和 YAML 结构。仅将目录元数据发布为静态文件 `/cardigann.json`，其中包含各来源的完整提交、文件路径和校验值。公开认证字段名，不会发布 YAML、请求模板或凭据值。相同 ID 优先选 Jackett，同源优先选较高的数字版本，最后按路径升序选取。重复数为文件数减去唯一 ID 数。每份定义只统计首个不兼容原因，`/cardigann.json` 里列出各版本的具体原因。

当前来源、固定提交、归档摘要和数量见 [trackers.lock.json](trackers.lock.json)。目录按当前部署可用的出口显示可添加数量。编译通过无法保证站点在线或账号有权限。

- 15 个 HTTP、内网或 I2P 站点需要[指定可信出口](#为特殊站点指定网络出口)。缺少授权时不能直连。HTTP 在出口到站点之间仍是明文。
- 12 个站点在取种前需要致谢、评论或重新登录。其中 Drugari 同时要求专用出口。客户端可通过 Torznab 的 `requiresaction` 判断。管理员打开签名链接后须逐次确认。失败请重新搜索获取新票据，重复提交不会再次执行。评论和密码不保存。
- 访客验证请在原站完成并导入 Cookie。仅提供磁链的私站在兑换签名链接时只返回 BTIH，不转发私有 tracker 地址。依赖专属 tracker 的资源可能无法找到节点。
- 使用 [Torznab 上游](#接入-jackett-或-prowlarr-原生索引器) 接入 Jackett 或 Prowlarr 的原生 C# 索引器。这些实例需要另行运行上游，单独计数。
- 修复单站时查阅[站点适配说明](#修正单个站点)。构建时自动发现文件，可将改动限定到一个来源的一个版本。

搜索结果按站点规则显示免费、半价及上传倍率。Torznab 用 `downloadvolumefactor` 和 `uploadvolumefactor` 返回倍率，缺失的倍率不作推断。

规则兼容数表示固定版本能编译成受限规则，站点在线状态以实例测试为准。Worker 单独打包规则，按定义请求搜索页并在取件时解析详情。默认仅允许同源 HTTPS，Internet Archive 取种还允许其编号镜像的种子路径。搜索页上限 2 MiB，v1 种子上限 4 MiB。客户端使用 `t=search`、`cat`（逗号分隔的 Torznab 分类）、`offset` 和 `limit` 在定义返回的页面中查询。种子链接有效期 15 分钟，磁力链接通过 `magneturl` 或 302 返回。站点未提供的数据和固定占位人数不计入结果。

</details>

### 自动同步站点

GitHub Actions 的 **Tracker sync** 每天 UTC 05:23 检查 Jackett 和 Prowlarr 默认分支。也可在 Actions 中手动运行，勾选 `dry_run` 只输出变更计划。勾选 `verify_only` 只核对当前 main 提交的 Workers Builds 发布结果，不创建 PR 或发布，优先于 `dry_run`。本地使用 Node 24 执行 `node scripts/sync/plan.mjs`，返回 `null` 表示无需更新。

<details>
<summary>配置自动更新、审核与回滚</summary>

有变化时，机器人在 `automation/tracker-catalog` 分支创建或更新同一个 PR，只提交 `trackers.lock.json`。PR 列出新增、修改、删除的站点和需要审核的版本。检查包括完整构建、测试、接口契约和对应提交的 Workers Builds 预览。全部通过且主干与候选提交未变时自动合并。发布后再次核对生产目录的 SHA-256 和健康状态。发布验证失败会让工作流报错，不自动回滚。

删除来源版本、已有站点的登录配置或凭据去向改变（包括下载路径及其依赖字段）、下载前置操作变化、适配器覆盖字段发生变化、出现不兼容指令时，PR 标题带有 `[Review]`，不自动合并。公共站点不带凭据的普通域名轮换允许自动更新。若需手动接管，请将 PR 转为草稿。上游归档无法下载时本次运行报错，不替换可用版本。

自部署仓库需启用 Actions，允许 GitHub Actions 创建 PR，并为主干和分支启用 Workers Builds。在 GitHub 的 Rulesets 为 `main` 启用必需状态检查，选中对应的 Workers Builds 检查和 “Require branches to be up to date before merging”，不要让同步机器人绕过规则。缺少该规则时只提 PR。默认从 `wrangler.toml` 的 Worker 名称和自定义域名推导预览检查名与生产地址。可用仓库变量 `TRACKER_PREVIEW_CHECK` 覆盖检查名称。生产发布时由 Workers Builds 在部署后读取线上目录和健康状态，GitHub 核对合并提交对应的构建结果。在 Workers Builds 配置 `TRACKER_PRODUCTION_URL` 可覆盖生产地址。没有自定义域名时请配置该变量。构建后可在本地运行 `node scripts/sync/github.mjs probe` 单独复验。工作流使用 GitHub 内置令牌，无需配置个人令牌。同步范围是两套 YAML 目录。外部原生索引器由部署者自行配置。

本地运行 `node scripts/catalog.mjs rollback && cp artifacts/cardigann.json dist/` 可将已有构建恢复至上一次不同的目录。干净构建环境没有本地备份，需还原上一次的固定版本配置并重新构建。目录更新和回滚不访问 D1，不会改动已保存的实例。

</details>

### 为特殊站点指定网络出口

带有 `http`、`local` 或 `i2p` 路由的站点默认禁用直连。即使站点允许匿名搜索，也要先由部署者绑定隧道，再给站点指定可选出口。普通 HTTPS 站点和音乐服务沿用已有的出口设置。

<details>
<summary>配置出口白名单与排查连接问题</summary>

#### 配置部署环境

1. 在隧道所在网络确认目标服务可达。让该网络的 DNS 把固定服务名解析到实际服务。为 I2P 配置能解析并访问目标的现有出口。NabMux 不会安装 I2P 路由器。
2. 在部署环境设置以下变量。用实际隧道 UUID 替换示例值。已有的音乐出口也要保留在同一份 `MUSIC_TUNNELS` 配置里。

```sh
export MUSIC_TUNNELS='{"home":"550e8400-e29b-41d4-a716-446655440000","i2p":"550e8400-e29b-41d4-a716-446655440001"}'
export TRACKER_ROUTES='{"bitmagnet":["home"],"magnetissimo":["home"],"postman":["i2p"],"upstream-family":["home"]}'
```

3. 通过项目的 `pnpm run deploy` 发布。脚本把别名映射到 `EXIT_HOME`、`EXIT_I2P` 等绑定，把站点白名单写入 Worker 的 `TRACKER_ROUTES` JSON 变量。生产环境可用 `"inherit"` 保留已有同名绑定。预览环境独立使用 `PREVIEW_MUSIC_TUNNELS` 和 `PREVIEW_TRACKER_ROUTES`，只接受实际 UUID。
4. 在控制台为实例选择允许的出口并测试。一个站点可列出多个别名，实例只使用选中的一个。删掉站点或别名并重新部署即可撤销授权。旧实例的后续请求也会重新检查授权。

白名单的键是站点定义的 `id`，同一站点的不同版本共用。部署时配置的本地 Torznab 上游使用 `upstream-<name>`，例如上游 `family` 对应 `upstream-family`。值是别名数组。别名以小写字母开头，只含小写字母、数字和下划线，最长 32 个字符。禁止 `direct`。不要在白名单中放 URL、密钥或 Cookie。

#### 访问边界与排错

- HTTP 站点沿用定义中的原始域名。本地服务使用固定地址，例如 `http://bitmagnet:3333/` 和 `http://magnetissimo:4000/`。Postman 使用 `http://tracker2.postman.i2p/`。本地上游由部署配置指定完整 API 地址。
- 只允许同协议、同主机、同端口的请求和重定向。用户输入不能改写来源。HTTP 在隧道出口至站点之间仍是明文，请只授权可信网络和服务。
- 部署脚本拒绝无效 JSON、非法别名及未绑定的出口。运行时配置缺失或无效、所选出口未授权或绑定不可用时，请求在发出前失败。隧道失败后不会切换出口或直连。先核对站点 ID 和绑定，再从出口网络检查 DNS、端口与服务状态。

</details>

### 接入 Jackett 或 Prowlarr 原生索引器

在自己的 Jackett 或 Prowlarr 上配置好索引器，先确认能搜到已知资源。NabMux 通过 Torznab 调用它，C# 代码仍在上游运行。每个入口只对应一个索引器。只连接自己信任的服务，它会收到实例密钥和搜索词。

<details>
<summary>配置上游地址、分类与凭据</summary>

#### 设置构建环境

将以下示例中的地址换成上游单个索引器的 Torznab API 地址，在执行构建的环境里设置 `TRACKER_UPSTREAMS`。不配置时不添加入口。修改后重新构建并部署。

```sh
export TRACKER_UPSTREAMS='[
  {"id":"cinema","url":"https://index.example.org/3/api","categories":[2000,2040]},
  {"id":"family","url":"http://jackett:9117/api/v2.0/indexers/example/results/torznab/api","route":"local"}
]'
```

- `id` 使用 1 至 64 个小写英文字母、数字或连字符，且必须唯一。公开平台名形如 `bt:Torznab:0:family`。更换上游时请用新 ID 创建实例，以免把旧实例密钥发送给另一台服务。
- 公网入口使用 HTTPS 域名和默认端口。Prowlarr 路径形如 `/3/api`，Jackett 路径形如 `/api/v2.0/indexers/example/results/torznab/api`，两者均可带反向代理路径前缀。不要使用聚合入口、带用户信息的 URL、查询参数或片段。部署配置里不要放 API Key。
- 内网 HTTP 地址必须设置 `"route":"local"`。可使用 `jackett:9117`、`prowlarr:9696` 等内网服务名或 RFC 1918 私网 IPv4 地址。按[出口配置](#为特殊站点指定网络出口)绑定专用隧道，在 `TRACKER_ROUTES` 中为 `upstream-family` 指定允许的出口。确认出口 DNS 指向预期服务，并限制出口的网络权限。隧道出口到服务之间是明文 HTTP。
- `categories` 是向客户端公布的 Torznab 分类编号，省略时公布八个主类。请按该索引器实际支持的分类填写。搜索时 NabMux 读取上游 `caps`，再按请求的分类核对返回项。

#### 连接与验证

在控制台选择入口和出口，给实例填写上游的 `apikey`，用已知能命中的关键词测试后保存。重连也需要搜索命中。上游必须支持普通搜索，测试只收到 `caps` 或空列表时不会通过。每个实例独立保存凭据。上游可能把密钥放在请求查询串中，请关闭或脱敏代理和上游的请求日志。

请让反向代理在搜索结果中生成同一来源、同一路径前缀的下载链接。Prowlarr 使用 `/3/download`，Jackett 使用 `/dl/example/`。上游请求不跟随重定向。直接指向外部站点的种子链接无法取件。客户端使用 NabMux 签发的限时链接取件，磁链只保留经过校验的 BTIH。种子文件须通过格式校验，文件本身仍可能包含私有站点的 announce 凭据，请只向可信客户端开放取件。

</details>

### 修正单个站点

先在 `/cardigann.json` 里找到站点，记录 ID、来源和版本。目录由固定归档生成，不直接编辑构建产物。每个站点的修正在 `trackers/<id>.json` 里，文件名就是注册键。没有修正的站点直接编译原始定义。

<details>
<summary>查看补丁示例和验证步骤</summary>

例如，假设只有某站 Prowlarr v11 的搜索行选择器发生变化，可添加以下内容。用该版本的第一条 `links` 原样填写 `origin`。

```json
{
  "origin": "https://example.org/",
  "patches": [
    {
      "source": "Prowlarr/Indexers",
      "version": 11,
      "path": "search.rows.selector",
      "value": "table.results > tbody > tr.release"
    }
  ]
}
```

省略来源或版本将匹配该站的所有对应版本。Jackett 的版本号为 0。路径用点分隔，数组从 0 开始。目标字段必须存在，只有登录规则允许新增。值为 null 表示删除字段。原地址变更、修正未命中、字段路径失效或修正后无法编译都会中止构建。

- 用 `probe` 设置默认测试关键词。用 `route` 选择需要授权的 http、local 或 i2p 出口。实际可选出口由部署者决定。
- 用 `action` 声明取件前需要用户授权的 thanks、comment 或 login。先检查定义的请求方法、参数和值。动作与取件必须同源。
- 只提供哈希的认证站点可设 `privateHash`。客户端用签名链接取件，磁链只含 BTIH。
- 更新时检查原始 YAML，若上游已修复，删除相应补丁并保留回归样本。样本只用合成内容，不提交真实凭据、网页或种子。

运行 `node scripts/catalog.mjs` 重新生成目录，再运行 `pnpm verify`。回归测试应直接加载站点的编译结果，检查请求、提取和交付。只有多站共享的新语义才需要改执行器。部署时先在预览上用已授权资源测试，再保存实例。

</details>

## 参与贡献

- **报告问题**时请附上版本、来源 ID、复现步骤和预期结果。请移除 Cookie、密钥、签名链接和私有种子中的账号信息。
- **修复站点**请先看[单站补丁示例](#修正单个站点)，用合成数据补充回归测试。
- **修改功能**前可查阅[产品范围](spec/README.md)、[行为场景](spec/features/)、[架构决策](docs/adr/)和[实测记录](spec/delivery.md)。

本地开发使用 Workers 运行时。将本地密钥写入已被 Git 忽略的 `.dev.vars`，并为本地地址登记 OIDC 回调。

```sh
pnpm exec wrangler d1 migrations apply DB --local
pnpm build
pnpm dev
```

提交前运行 `pnpm verify` 检查依赖边界、类型、测试、构建和部署打包。修改 Torznab 接口后运行 `pnpm contract`，检查 [OpenAPI 文档](docs/index-protocol.json) 的变化。

## 许可与致谢

NabMux 以 [AGPL-3.0](LICENSE) 发布。项目使用了 [saas-web-starter 的起始文件](LICENSE.starter) 和 [AirTrove](https://github.com/bonaysoft/airtrove) 的音乐适配器。感谢 [Jackett](https://github.com/Jackett/Jackett) 和 [Prowlarr](https://github.com/Prowlarr/Indexers) 社区维护站点定义。
