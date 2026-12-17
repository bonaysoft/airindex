<div align="center">

# NabMux

### One Torznab endpoint for music platforms and BitTorrent trackers.

Connect each source once. Search it from Lidarr, Sonarr, Radarr, or Prowlarr.<br>
Run your own indexer on Cloudflare Workers with a GitHub fork.

[![Check](https://github.com/bonaysoft/nabmux/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/bonaysoft/nabmux/actions/workflows/check.yml)
[![License](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
[![Runs on Cloudflare Workers](https://img.shields.io/badge/runs%20on-Cloudflare%20Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)

[Self-hosting](#self-hosting) · [First search](#first-search) · [Torznab API](#torznab-api) · [Advanced setup](#advanced-setup) · [Contributing](#contributing)

</div>

## Why NabMux?

If you use several media apps, adding a new tracker or renewing a session can mean updating each app separately. NabMux keeps those settings in one place. Give each app its own API key and point it at the same URL. You can replace a source or revoke a client without reconfiguring the others.

| Source | What clients receive |
| --- | --- |
| Music platforms including NetEase Cloud Music, QQ Music, and Kuwo | Full recordings at the qualities your account can access. See the [provider checks](spec/delivery.md#music-source-checks). |
| Public trackers | Torrent files or magnet links from the built-in Jackett and Prowlarr definitions. |
| Private and semi-private trackers | Short-lived download links and traffic multipliers when supplied by the tracker. |
| Your own Jackett or Prowlarr | Results from individual native indexers exposed over Torznab. |

NabMux has one administrator. Media apps only need client keys. Your downloader still manages transfers and queues.

## Self-hosting

You need a GitHub account and a Cloudflare account with Workers and D1 enabled. Cloudflare builds your fork. You can use the provided `workers.dev` address without a custom domain, a local checkout, or an identity provider.

### 1. Deploy your fork

1. [Fork NabMux](https://github.com/bonaysoft/nabmux/fork) into your GitHub account.
2. Open [Create a Worker](https://dash.cloudflare.com/?to=/:account/workers-and-pages/create), choose **Connect GitHub**, and select your fork.
3. Use the settings below. Disable builds for non-production branches on your fork.
4. Select **Deploy**. The first build downloads and verifies the pinned tracker catalog, creates the D1 database, applies migrations, generates the `MASTER_KEY` Worker secret, and publishes the console.

| Workers Builds setting | Value |
| --- | --- |
| Worker name | `nabmux` |
| Production branch | `main` |
| Root directory | Repository root |
| Build command | Leave empty |
| Deploy command | `pnpm run deploy:fork` |

Use an account where the Worker and database name `nabmux` are available. The deploy token needs permission to edit Workers scripts and D1 databases. The fork command uses [wrangler.fork.toml](wrangler.fork.toml). The upstream project's `deploy` and `preview` commands target its own infrastructure.

### 2. Unlock the console

The site starts locked. Only someone with access to your Cloudflare account can configure sign-in.

1. Generate a random key of at least 32 characters in your password manager. Save it as your administrator key.
2. In **Workers & Pages → nabmux → Settings → Variables and Secrets**, add a **Secret** named `ADMIN_KEY`. Paste the key and deploy the change. This is a runtime secret, separate from build variables.
3. Open the Worker's HTTPS address and sign in with that key. The console currently uses Simplified Chinese. Enter your administrator key in the single sign-in field.

Changing `ADMIN_KEY` signs out existing key sessions. Use this to recover access if you lose your key. Leave `MASTER_KEY` unchanged. It encrypts stored credentials and sessions, and Cloudflare cannot show you its value after creation. Neither secret belongs in a media client.

<details>
<summary>Optional single sign-on with OpenID Connect</summary>

Register a public client with authorization code flow and PKCE (S256). Use the exact callback URL `https://YOUR-WORKER/auth/callback`. Add all three values as Worker **Secrets** so they survive deployments.

| Secret | Value |
| --- | --- |
| `OIDC_ISSUER` | Issuer URL matching the provider's discovery document |
| `OIDC_CLIENT_ID` | Public client ID |
| `ADMIN_SUB` | The administrator's exact `sub` claim for this client |

Only that subject can sign in. Setting any OIDC field disables key login, even if the other fields are missing. Remove the unused `ADMIN_KEY` after verifying sign-in. To switch back, set a fresh `ADMIN_KEY` and remove all three OIDC fields.

</details>

### 3. Update your instance

On GitHub, select **Sync fork → Update branch**. Workers Builds redeploys `main`, applies pending migrations, and keeps the existing database and secrets. No GitHub Actions workflow is required for this path.

## First search

1. Open **Indexers** and select **Add indexer**. Pick a public HTTPS tracker and keep the **Direct** exit.
2. Test with a title the tracker carries, such as an Ubuntu release on a Linux tracker. Save the indexer, then repeat the query in **Search**.
3. Open **Clients**. Create a separate key for each app, copy its connection settings, and run the app's Torznab connection test.

| Client | URL | API path | Categories |
| --- | --- | --- | --- |
| Lidarr | Your Worker origin | `/api` | `3000` Audio |
| Sonarr | Your Worker origin | `/api` | `5000` TV |
| Radarr | Your Worker origin | `/api` | `2000` Movies |
| Prowlarr | Your Worker origin | `/api` | All |

Use only accounts and content you have permission to access. Treat private torrent files as credentials. They can contain personal tracker passkeys.

## Torznab API

Set `NABMUX_URL` to the HTTPS origin without a trailing slash and `NABMUX_KEY` to a client key. Check capabilities before running a search.

```sh
curl -fsS -H "Authorization: Bearer $NABMUX_KEY" "$NABMUX_URL/api?t=caps"
curl -fsS -G -H "Authorization: Bearer $NABMUX_KEY" "$NABMUX_URL/api" \
  --data-urlencode 't=search' --data-urlencode 'q=Ubuntu'
```

Clients can also send `apikey` in the query string. Redact it from logs. Never forward a client key to a download URL.

- Use `t=music`, `t=movie`, or `t=tvsearch` for a specific media type. TV searches accept `season` and `ep`. Music searches accept `source` and `quality`.
- Filter by `indexer` or comma-separated `cat` IDs. Pagination uses `offset` and `limit` (100 by default, up to 300). Results alternate between sources while preserving each source's order.
- Check `X-Failed-Sources` for partial failures. If every source fails, the request fails.
- Follow the enclosure URL for audio or torrents. Signed links expire after 15 minutes and can be revoked sooner. Search again for a new link. Public results may also include `magneturl`.

See the [OpenAPI contract](docs/index-protocol.json) for request parameters, response types, and error codes.

## Advanced setup

### Browser sync

For sources that use browser sessions, open **Settings → Browser sync**. Create a sync key, choose an exit, and copy the server address, UUID, and password into [CookieCloud](https://github.com/easychen/CookieCloud). Sign in on the provider's own website. Keep the browser signed in and syncing. NabMux checks each session on the selected exit and cannot renew expired sessions on its own.

### Network exits

Direct uses the Worker's network. A [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/) lets a source use a network you control. If the tunnel goes offline, that source fails without switching to Direct.

<details>
<summary>Connect a tunnel or allow a private network</summary>

Run `cloudflared` on a host in the target network and verify its connection in Cloudflare. No public hostname is required. Add the following **build variables** to Workers Builds and redeploy. Replace the example UUID with the tunnel ID, never its token.

```text
MUSIC_TUNNELS={"home":"550e8400-e29b-41d4-a716-446655440000"}
TRACKER_ROUTES={"bitmagnet":["home"],"upstream-family":["home"]}
```

- Alias names start with a lowercase letter and contain up to 32 lowercase letters, digits, or underscores. The name `direct` is reserved.
- `TRACKER_ROUTES` is required only for HTTP, local, or I2P sources. Each key is a site ID or `upstream-<id>`. The exit network must resolve and reach the destination. Plain HTTP remains unencrypted beyond the tunnel.
- Creating a binding requires [Workers VPC permissions](https://developers.cloudflare.com/workers-vpc/configuration/vpc-networks/). After the first successful deployment, `{"home":"inherit"}` keeps the binding. Only deploy trusted code with access to your network.

Test the exit in **Settings → Network exits**, select it on the indexer, and verify a search and an authorized download. For IP-bound sessions, use the same network as the browser. Switch affected sources away from an exit before removing it.

</details>

### Connect Jackett or Prowlarr

<details>
<summary>Use a native indexer from an existing instance</summary>

Add `TRACKER_UPSTREAMS` as a build variable with a JSON array of individual Torznab endpoints, then redeploy.

```json
[
  {"id":"cinema","url":"https://index.example.org/3/api","categories":[2000,2040]},
  {"id":"family","url":"http://jackett:9117/api/v2.0/indexers/example/results/torznab/api","route":"local"}
]
```

Use HTTPS for public endpoints. The local example needs the `upstream-family` route above. Keep credentials out of URLs and build settings. Enter the upstream API key in the console, test a known match, and save. A capabilities response or an empty result alone cannot verify the connection.

Choose a new ID when replacing a server so saved credentials stay with their original destination. Reverse proxies must preserve the origin and download path prefix. Upstream redirects are rejected.

</details>

### Tracker catalog

The build verifies the archives pinned in [trackers.lock.json](trackers.lock.json). Inspect `/cardigann.json` for site IDs, source revisions, and compatibility details. A supported definition can still point to an offline site or require an account. A tracker that requests a comment, thanks, or another login requires administrator approval for each download.

<details>
<summary>Maintain a custom site definition</summary>

Add `trackers/<id>.json` using the original first URL as `origin`. For example, restrict a changed selector to one source and version.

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

Omitting a source or version broadens the patch. Jackett uses version 0. Paths use zero-based array indexes and `null` removes a field. Use `probe` for a test query, `route` for restricted exits, `action` for approval, and `privateHash` for authenticated hash-only results. Rebuild with `node scripts/catalog.mjs` and test with synthetic fixtures.

The upstream **Tracker sync** workflow checks for changes daily. It opens a review for sensitive changes such as credential routing or new download actions. Personal forks receive the pinned catalog through **Sync fork**. To roll back, restore the previous lock file and rebuild.

</details>

## Contributing

Use Node.js 24 and pnpm 10. Create a local `.dev.vars` with separate random values of at least 32 characters for `MASTER_KEY` and `ADMIN_KEY`. Keep this file private.

```sh
pnpm install --frozen-lockfile
pnpm exec wrangler d1 migrations apply DB --local --config wrangler.fork.toml
pnpm build
pnpm dev
```

Run `pnpm verify` before submitting changes. Run `pnpm contract` after a Torznab change and review the generated OpenAPI diff. Report bugs with a source ID, steps to reproduce, and expected results. Remove cookies, keys, signed URLs, and private torrents from reports.

[Product scope](spec/README.md) · [Behavior scenarios](spec/features/) · [Architecture decisions](docs/adr/) · [Release checks](spec/delivery.md)

## License and credits

NabMux is licensed under [AGPL-3.0](LICENSE). It includes [starter code](LICENSE.starter) and music adapters from [AirTrove](https://github.com/bonaysoft/airtrove). Thanks to [Jackett](https://github.com/Jackett/Jackett) and [Prowlarr](https://github.com/Prowlarr/Indexers) for maintaining the tracker definitions.
