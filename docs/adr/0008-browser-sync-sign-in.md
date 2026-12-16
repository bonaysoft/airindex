# 0008 Browser sync as the sign-in source

Status: proposed

Supersedes the per-provider QR, SMS and form sign-in in 0004 for sites that hold a browser session.

## Context

Each music provider and private tracker had its own sign-in flow in the Worker. The flows broke when a site changed its login page or added risk checks, and the server had to refresh sessions it could not keep alive. The administrator is already signed in to these sites in a browser, and the CookieCloud extension can upload that browser's cookies to a server that speaks its protocol.

## Decision

Air Index implements the CookieCloud server at `/cookiecloud`. An administrator creates a sync key, which holds a sealed password and a network exit. Each upload is decrypted with the key and passed to every provider that declares a web sign-in page and can read its session from cookies, through the `browser` port, and to every tracker whose rule signs in by cookie or form with a login test. A session that passes its own check on the key's exit enables or updates one indexer per platform. An existing indexer for that platform is adopted. A later sync with the same account keeps its links, another account revokes them, and a missing session signs the indexer out. The server never refreshes a session; the browser does.

Sites that can sync are no longer added or connected by hand. Public trackers, trackers that need an API key or a CSRF token, and providers whose credential is an app token or developer key keep the manual flow.

## Consequences

Sign-in follows the site's own web login, including its captcha and two-factor checks, and Air Index stops maintaining QR and form flows for these sites. A session is used from the key's exit, so a site that binds a session to the browser's IP needs a tunnel on the same network. The encrypted upload is kept so other browsers can download it with the key, as the protocol serves it to anyone holding the UUID. Its key is derived from the UUID and password and has 64 bits, so the UUID is treated as a secret too. An upload is applied only when its own timestamp is newer than the last one, which keeps a replayed upload from restoring an old session. Removing a key signs out every indexer it manages.
