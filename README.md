# KOBA

A Rust Console Edition server-management dashboard plus KOBAbot, built for
PS5/Xbox servers that can't run mods: everything works over RCON, with the
dashboard as the control surface.

The official KOBA GAMES wordmark and red flame mark live in `public/assets/` (`koba-wordmark.png`,
`koba-mark.png`) with the favicon set at `public/favicon.ico`, `public/favicon.png` and
`public/apple-touch-icon.png`. The supplied official lockup — white KOBA lettering with a black
outline, red GAMES lettering and the flame mark — is used on light and dark surfaces. The legacy
`koba-wordmark-white.png` filename is kept for dark headers, and KOBAbot uses the same official
wordmark in `kobabot/assets/` for Discord embeds. The site uses a white canvas with black type and
#F80801 red accents. Shared colour, type, surface and brand tokens are defined once in `public/tokens.css`;
`public/theme.css` applies the light identity across the landing page, both dashboards, the
Kit Builder and public server pages. `--accent-grad`, inline gradient icon stops, chart
defaults and the social-logo masks all consume those tokens. Social SVGs are monochrome masks
filled with the CSS gradient, so there are no duplicated stop colours.

## Run it

```sh
npm run dev        # dashboard + API on http://localhost:8787
```

Requires Node 22.6+ (the server runs TypeScript directly via type stripping).
Runtime data lives in `data/db.json` and is seeded on first start; delete it to
start over.

## Deploy

Build the two downloadable archives (default output `~/Desktop/koba zips`):

```sh
npm run package:zips
```

Copy the runtime to a local or remote directory without touching its data,
secrets or installed dependencies:

```sh
npm run deploy -- --target user@host:/var/www/koba
npm run deploy -- --target user@host:/var/www/koba --apply \
  --restart 'systemctl --user restart koba-app.service' \
  --health http://127.0.0.1:8787/api/health
```

The first command is a dry run. `--apply` performs the rsync. `data/`, `backups/`,
`.env` files, `node_modules/`, `kobabot/` and `bot/` are always excluded, so a
deploy cannot overwrite the target's database or credentials. A local destination
is created when needed; a remote destination must already exist and be writable.
See `./scripts/deploy.sh --help` for the environment-variable equivalents.

For versioned releases, checksums and rollback:

```sh
npm run deploy -- --target user@host:/var/www/koba --release --apply
npm run deploy -- --target user@host:/var/www/koba --list
npm run deploy -- --target user@host:/var/www/koba --rollback --apply
```

`--release` writes `releases/<timestamp>-<git-sha>/`, generates and verifies
`SHA256SUMS`, then atomically switches the `current` symlink. The release gets
a `data` symlink to the target's persistent `data/` directory, so switching
releases does not switch databases. Run the service from `current` (or use
`--restart` after the switch). `--rollback` selects the previous release, or
pass a release id, and verifies its checksums before switching. `--list` marks
the active release with `*`.

## Plans and trial

Landing plan buttons open Business sign-up with the selected plan. The choice is
stored on the account and shown in the Business dashboard's **Plan & trial**
card. Once Discord and a server are connected, **Start Pro trial** or **Start Max
trial** calls `POST /api/plan/trial`; the bridge verifies the Discord account is
the server owner or has **Manage Server**, then starts the 60-day trial
immediately. `GET /api/plan` returns the live plan. `POST /api/plan/checkout`
creates a server-side Stripe Checkout Session when `STRIPE_SECRET_KEY`,
`STRIPE_PRICE_PRO` and `STRIPE_PRICE_MAX` are set; the secret never reaches the
browser. Add `STRIPE_PRICE_PRO_ANNUAL` and `STRIPE_PRICE_MAX_ANNUAL` to offer
yearly plans too. Checkout is per account, rate-limited, guarded against double
clicks and rejected while an active subscription already exists, so an account
must use **Manage billing** rather than creating a second subscription. The
legacy `KOBA_PLAN_CHECKOUT_URL` redirect still works as a monthly fallback, and
card checkout returns a clear setup error when neither is configured.

Extra game servers are sold from the dashboard plan card as one more recurring
item on the same subscription: set `STRIPE_PRICE_SEAT` ($4.99/month per extra
game server) and optionally `STRIPE_PRICE_SEAT_ANNUAL` ($49.90/year).
`POST /api/plan/addon` adds or removes that item on the account's active
subscription and returns the new `extraServers` count; accounts without an active
subscription get a 409 instead of a second subscription. `op: "remove"` lowers
the quantity and deletes the item at zero, so the recurring line stops. Every
change is sent with one `proration_date` (returned as `proratedAt`) so Stripe
prorates against a single instant, and the browser's per-click `requestId` becomes
the Stripe idempotency key so a retried click is replayed rather than charged
twice. Stripe events recompute
`extraServers` from the subscription items, so removing the seat in the billing
portal takes it back. KOBAbot's guild-plan sync adds one game server per extra
server and no Discord seats: a site plan grants only its included seats (Pro 1,
Max 2) through `memberships`, so the allowance matches the public copy exactly.
The count is capped at 10, and a lapsed site plan removes the membership the site
created.

### Bulk networks (internal)

Max stays the highest self-serve plan. Extra game servers are self-serve up to
`MAX_EXTRA_SERVERS` (10) in `server.ts`, so the largest automatic checkout is 13
game servers on Max ($17.99 + 10 × $4.99 = $67.89/month). Above that, quote by
hand — do not add a volume tier before there is demand.

| Game servers | Standard (Max + add-ons) | Suggested discount | Quoted rate |
| --- | --- | --- | --- |
| 4–9 | $22.98–$47.93 | none, self-serve | standard checkout |
| 10–19 | $52.92–$97.83 | ~20% off the add-ons ($3.99 each) | ~$45–$82/mo |
| 20+ | $102.82+ | ~30% off the add-ons ($3.49 each) | ~$77+/mo |

Bill a bulk rate without new code: the customer subscribes to Max with the extra
quantity they need — the webhook still reads `plan` and `extraServers` normally —
then attach a Stripe coupon or promotion code for the difference. A network that
also needs a second Discord community should wait for the seat work to settle, or
run two Max accounts under the same arrangement.

The RCON manager polls every enabled server in parallel with a 4 s per-command
timeout and now skips a pass while the previous one is still running, so one dead
server in a large estate cannot stack sockets against the rest.

Stripe sends signed subscription events to `POST /api/stripe/webhook`. Set
`STRIPE_WEBHOOK_SECRET` to the endpoint signing secret and use recurring monthly
or annual price IDs for each tier. The handler stores the plan, status, period
end and Stripe IDs on the account. `POST /api/plan/portal` creates a Stripe
Customer Portal session for accounts with a Stripe customer; enable the portal
in the Stripe dashboard and allow the plans you sell there. `GET
/api/internal/guild-plan/:guildId` is the `BOT_API_SECRET`-protected endpoint
KOBAbot polls; it matches the guild to the account's connected server or Discord
owner and returns `{ ok, linked, plan, trial, extraServers }`. A connected
server can be disconnected with `DELETE /api/auth/guild`; the dashboard remembers
that choice so owner auto-link cannot silently reconnect it.

`GET /api/internal/blacklist` is the same-secret endpoint KOBAbot polls every
three minutes. It returns `{ ok, guilds, users }`, each an array of Discord IDs,
and nothing else: reasons and staff emails stay on the dashboard. On the next
pass the bot refuses commands from those users and leaves those servers. Staff
manage the list on the staff dashboard (see **Staff dashboard**); mods can block for
up to 30 days, admins permanently, and every change needs a reason. An unset `BOT_API_SECRET` answers 503 and a
wrong secret 401, so a misconfigured host never looks like an empty blacklist.

The same list is editable from the **Blocked users & servers** card on the
Business dashboard. A Stripe chargeback blocks the payer's Discord account and
every connected server on its own (`charge.dispute.created`,
`charge.dispute.funds_withdrawn`, or a `closed` dispute that was lost); a `won`
or `prevented` close, or `charge.dispute.funds_reinstated`, lifts only the
entries that dispute added, so a manual staff block is never undone by Stripe.
Blocking an already chargeback-blocked ID from the dashboard turns the entry
into a staff block, which survives a won dispute; a failed Stripe charge lookup
answers 5xx so Stripe retries instead of the dispute being dropped. Each dispute
also writes a `dispute` line to the account's billing log (amount, currency and
`blocked`/`released`), so a chargeback is visible there without opening Stripe.
While a dispute is open the plan is revoked: `/api/internal/guild-plan` answers
`plan: "basic", revoked: true`, so KOBAbot drops the account to Basic even if
Stripe still calls the subscription active. Winning the dispute or a fresh paid
checkout clears the hold; extra-server and seat changes are refused until then.
Bank inquiries (`warning_needs_response`, `warning_under_review`) are not
chargebacks — no funds have moved — so they block nothing; `warning_closed`
resolves without a block.

```sh
npm run billing:check   # fake Stripe API: Checkout Session, webhook, plan sync, cancellation
npm run oauth:check     # fake Discord/Xbox provider: state, token exchange, profile, session
```

`npm run plan:check` compares landing prices, limits, trial copy and CTA links
with `kobabot/src/config/plans.js`. The GitHub workflow
`.github/workflows/koba-plan-copy.yml` runs it on every push and pull request.

## Remote access

The dashboard can be published through a password-protected Cloudflare tunnel:

```sh
./scripts/koba-tunnel.sh start
./scripts/koba-tunnel.sh status
./scripts/koba-tunnel.sh logs
./scripts/koba-tunnel.sh stop
```

`start` waits for the app, starts the loopback auth proxy, waits for the tunnel,
and prints the public URL. `Ctrl+C` during startup cleans up both processes.
Credentials live in `.run/koba-tunnel/auth.env` with mode `600`; failed Basic Auth
attempts are rate-limited per client after 10 failures in 15 minutes. The limits
can be tuned with `KOBA_AUTH_MAX_FAILURES`, `KOBA_AUTH_WINDOW_MS`, and
`KOBA_AUTH_BLOCK_MS` in the proxy environment.

Without extra configuration this uses a rotating `trycloudflare.com` URL. For a
stable URL, create a named Cloudflare tunnel with a public hostname whose
service is `http://127.0.0.1:8788`, then prepare the local configuration from
the tunnel token:

```sh
# Create the tunnel and DNS route in Cloudflare first. The token is read from a
# file so it never appears in shell history.
./scripts/prepare-koba-stable-tunnel.sh \
  --url https://koba.example.com \
  --token-file /secure/path/koba-tunnel.token
systemctl --user restart koba-app.service
systemctl --user restart koba-tunnel.service
./scripts/validate-koba-config.sh --require-stable
```

The helper writes `.run/koba-tunnel/stable.env` and `.env` (both mode `600`),
and never prints the token. `scripts/koba-tunnel.env.example` remains available
if you prefer to create the files by hand. The token stays out of git.

To keep both the dashboard and the tunnel running under systemd user services:

Stop any foreground `npm run dev` process first, then install the services:

```sh
./scripts/install-koba-app-service.sh
./scripts/install-koba-tunnel-service.sh
systemctl --user status koba-app.service koba-tunnel.service
```

The app service runs `server.ts` on port `8787` with `Restart=on-failure` and
loads an optional project `.env` file for dashboard secrets. The tunnel service
runs `run` in the foreground, restarts on failure, and keeps the proxy and tunnel
children in its cgroup so systemd can stop them together.

For boot start without an interactive login, enable the user manager to linger:

```sh
loginctl enable-linger "$USER"
```

With linger enabled, both enabled user services start at boot. Without it they
start at the next login, which is not sufficient for a headless server. Verify
the installed configuration with `./scripts/koba-tunnel.sh status` and
`systemctl --user is-enabled koba-app.service koba-tunnel.service`.

## Operations

Validate the installed boot/stable configuration and run the post-reboot smoke
test without changing files:

```sh
./scripts/validate-koba-config.sh
./scripts/validate-koba-config.sh --require-stable
./scripts/reboot-smoke-test.sh
```

The smoke test now requires the stable tunnel by default. Use
`./scripts/reboot-smoke-test.sh --allow-quick` only while the named tunnel is
still being set up; a passing quick-tunnel run is not a stable-URL verification.

The app binds to `127.0.0.1:8787` by default so only the local tunnel proxy can
reach it. Set `HOST=0.0.0.0` explicitly if LAN access is required. The ops
scripts accept `KOBA_APP_URL` or `KOBA_PORT` for a non-default port; the Plesk
deployment uses `8792` because `8787` is occupied by another service there.

Daily backups of `data/db.json` and `data/uploads/` go to `backups/` with a
14-day retention window. Install the timer with:

```sh
./scripts/install-koba-backup-service.sh
systemctl --user list-timers koba-backup.timer
```

Rehearse a restore without touching live data:

```sh
./scripts/test-koba-backup-restore.sh
```

Each archive now has a `.sha256` checksum beside it, and the restore rehearsal
verifies it before extracting. For an offsite copy, put one of these in the
project `.env` (the backup service loads it):

```sh
# rsync over SSH (target directory must exist and accept the key)
KOBA_BACKUP_RSYNC_TARGET=backup@host.example:/srv/koba-backups/

# or rclone (remote and bucket/path must already be configured)
KOBA_BACKUP_RCLONE_REMOTE=remote:koba-backups

# optional: encrypt the offsite copy with an existing GPG public key
KOBA_BACKUP_GPG_RECIPIENT=ops@example.com
```

Only one offsite target may be set. A failed offsite copy leaves the local
archive intact, marks `koba-backup.service` failed and emits an alert when a
webhook is configured. Local retention is unchanged; apply lifecycle/retention
on the remote separately so a remote failure cannot delete the last good copy.

The rehearsal extracts the latest archive into a temporary directory, checks
the archive paths, validates `db.json`, counts restored uploads, and reports
whether the snapshot matches the live database. It never writes to `data/`.

A two-minute watchdog checks the app, the local proxy and, when configured, the
stable public URL. It restarts `koba-app.service` if the app is unhealthy and
restarts the tunnel only when the stable URL is configured and unhealthy.

Set `KOBA_ALERT_WEBHOOK` in `.env` to receive Discord/Slack-compatible alerts
for app, proxy, tunnel and offsite-backup failures. `KOBA_ALERT_COOLDOWN_SECONDS`
defaults to 900, so a persistent failure does not send an alert every tick.
Alerts are best-effort and journal logging continues without a webhook.

```sh
./scripts/install-koba-watchdog-service.sh
systemctl --user list-timers koba-watchdog.timer
```

The stable tunnel remains the only configuration that makes the public URL
survive a reboot.

### Cloudflare Access

Access is configured at Cloudflare's edge, not by a local file:

1. In **Zero Trust → Access → Applications**, add a **Self-hosted** application
   for the named-tunnel hostname.
2. Add an allow policy for the specific emails, email domain, or identity
   provider you want to admit.
3. Keep the local password proxy unless you deliberately remove it. Access and
   Basic Auth are separate layers; removing Basic Auth means the app is protected
   only by Access, so review the policy first.
4. The smoke test accepts `401`/`403`, and for a `302` verifies that the
   redirect is an HTTPS Cloudflare Access or same-host login page before
   passing. A `401` is the local Basic Auth challenge.

Access does not create a stable URL by itself; the named tunnel does. Without
Cloudflare account credentials the tunnel, DNS route and Access policy cannot
be created from this machine.

## Public routes

| Route | Serves |
| --- | --- |
| `/` | Public landing page. |
| `/app` | Authenticated dashboard shell; signed-out visitors get the sign-in screen. |
| `/kit-builder` | Public, no-login Rust Console kit builder. |
| `/skins` | Public Skin Directory for Rust Console appearances, gear and build pieces. |
| `/parser-generator` | Public log-parser command generator for grants, lists, claim wipes and Fallout. |
| `/rce-rgb-text` | Public Rust Console RGB text gradient generator. |
| `/rce-random-seed-generator` | Public Rust Console map seed generator. |
| `/rce-terrain-editor` | Public Rust Console terrain settings editor with generated commands. |
| `/colour-picker` | Public Rust Console colour picker for HEX, HEX8, ZORP, RGB and RGBA. |
| `/kit-management` | Public kit management guide covering the in-game UI, commands, gifting and Kit Vending Machines. |
| `/server-reference` | Public command reference and builders for modifiers, recyclers, vehicles, moderation, custom zones and command scheduling. |
| `/coc` | KOBAbot Code of Conduct. |
| `/:slug` | Published public server page built by its owner. Unpublished pages return 404. `/s/:slug` remains an alias. |
| `/landing` | Permanent redirect to `/`. |
| `/api/kit-catalog` | Public item catalogue (names, shortnames, categories and Gear eligibility) used by the Kit Builder. |
| `/api/public-pages/:slug` | Public JSON for a published server page. |

OAuth callbacks return to `/app` so the dashboard remains the authenticated surface.

## Email routing

Resend owns inbound mail for `koba.games` (`MX 0 receive.forge.rmta.net`), and the
free plan includes three inboxes: `support@`, `biz@` and `legal@`. Public pages
publish only routed addresses: `support@`, `business@`, `legal@`, and `safety@`
on the Code of Conduct. `business@` is the public alias for the `biz@` inbox, so two business addresses never compete in the footer.

`POST /api/email/inbound` receives Resend's `email.received` webhook, verifies
the Svix signature with `RESEND_WEBHOOK_SECRET`, and forwards with the original
sender as `Reply-To`:

| Recipient | Delivered to |
| --- | --- |
| `support@`, `legal@` | the matching inbox |
| `business@`, `creator@`, `partner@` | `biz@` |
| `safety@`, `admin@` | `support@` |
| any other `@koba.games` address | `support@` |

Every forward keeps the original alias in the subject (`Fwd: [creator] …`) and
the `X-KOBA-Alias` header, and dedupe is keyed per alias. Creator and partner
messages therefore stay distinguishable even though both land in `biz@`.
The shared `biz@` stream is deliberate for now: the free plan has three inboxes
and Resend does not guarantee plus-addressing, so the labels are the separation
mechanism. Revisit this only if a fourth inbox is added or creator/partner
volume needs separate queues.

Set up the webhook after deploying:

1. Add `RESEND_WEBHOOK_SECRET=whsec_…` to `.env`.
2. In Resend → **Webhooks**, add `https://koba.games/api/email/inbound` for
   `email.received`, then copy its signing secret.
3. Restart `koba-app.service` and send a test to `business@koba.games`.

Do not change the MX record: pointing `koba.games` at another mail host would
stop all three inboxes from receiving. The relay skips senders at `koba.games`,
deduplicates deliveries by email ID for 24 hours, caps attachments at 10 MB,
and sends from the destination inbox so SPF, DKIM and DMARC still align. Inbound
and forwarded messages both count toward the Resend quota.

The dedupe ledger, sender hit windows and failed messages persist in
`data/db.json` (`emailForwards`, `emailSenderHits`, `emailDeadLetters`), so a
restart cannot double-forward or reset the sender limit. Senders are limited to
`KOBA_EMAIL_SENDER_LIMIT` messages per ten minutes (default 20). Failures and
rate-limit drops become dead letters (with the original alias); a fan-out keeps
sending to the remaining aliases when one fails and queues every failed alias
for retry. They are exposed to
owners at `GET /api/email/dead-letters`, and raise one alert per alias per
`KOBA_EMAIL_ALERT_COOLDOWN_SECONDS` (default 900) through `KOBA_ALERT_WEBHOOK`;
failed alert deliveries are retried three times. Each forward carries a
`Idempotency-Key` (`emailId:alias`) so an ambiguous Resend failure can be
retried without sending twice. A message naming more than 10 routed aliases is
rejected instead of fanned out.

Owners see the latest 50 failures in the **Email relay** card on the business
dashboard, including the last inbound webhook time, whether the secret is
configured, and failed deliveries from Resend's webhook event log. Each row can
be retried or deleted, and the whole log can be exported as CSV from
`/api/email/dead-letters/export`. `npm run env:setup` also prompts for the
Resend webhook secret. Set `RESEND_WEBHOOK_ID` to pin the delivery log; without
it the dashboard finds the webhook whose endpoint ends in `/api/email/inbound`.

`npm run relay:check` starts a throwaway dashboard and fake Resend API to test
the signature check, per-alias labels, partial and full dedupe replay, persisted
dedupe and sender limits across a restart, idempotency keys, dead letters, alias
fan-out rejection and per-alias retry, and alert retries. It uses no real keys
and never touches
`data/db.json`.

`npm run emails:check` fails when a public page advertises an unrouted address,
when `biz@` is published next to `business@`, when an alias points outside the
three inboxes, or when the Svix verifier accepts a tampered or stale signature.

## Public Kit Builder

The builder at `/kit-builder` is client-only and needs no login. It uses the shared
`catalog.ts` catalogue through `/api/kit-catalog` and lays out the same 37 console kit
slots: 7 Gear (clothing/armour only), 24 Inventory and 6 Belt. The catalogue is imported
from `Desktop/rust items list/rust_console_edition_items.json` (1,207 rows) and merges
categories from the matching enriched KOBA item data; 1,203 command-safe items are
available in the builder. The four omitted rows (`Legacy Bow`, `Lumberjack Hoodie`,
`Military Flame Thrower`, `Mini Fridge`) have spaces in their shortnames and cannot be
used in console kit commands. Items can be clicked or dragged into slots, edited for
quantity and condition, moved between slots, and copied as Rust Console kit-manager
commands:

```
kit delete "Kit Name"
kit add "Kit Name" "rifle.ak" "1" "1" "Main"
```

Drafts and named kits stay in this browser's `localStorage`; share links carry a compact
base64 payload in `?kit=`. No server token, account or live-server write is involved.
Deploying a kit to a running server stays behind the authenticated dashboard at
`/app#/kits`.

The gallery, filled slots and selected-item panel show item artwork when the catalogue has
it. All 1,203 catalogue rows point at a local file under `public/assets/items/`. Run
`npm run icons:import` to rebuild the icon set: the importer copies only the icons available
locally and reports every item it cannot fill, so the catalogue never carries a third-party
image URL. Icons are used to identify items; Rust item names and artwork belong to Facepunch
Studios and Double Eleven, and KOBA is not affiliated with them.
The builder labels the source as **Rust Console** and shows a caveat that commands use the
Console kit manager, not PC plugins, and that artwork and item availability can change
between console updates.

## Public server pages

Server owners can build a public page at **Public page** in the dashboard. The editor
supports a page address, name, about text, avatar and banner uploads, ten social links,
and switches for the server store, marketplace preview and clans. **Save draft** keeps
changes private while preserving a previously published version; **Save and publish**
updates the live page at `/<slug>`; **Unpublish** takes it offline without deleting the
draft. Page images use the same cropped WebP upload pipeline and orphan cleanup as profile
images. Social URLs are normalised and validated server-side, and page writes are owner-only.

The public page is a client-rendered shell that reads `/api/public-pages/:slug`; it does not
expose accounts, profile records or unpublished drafts. The page shows live player counts,
marketplace listings and clan summaries from the dashboard data when those sections are
enabled.

## Dashboards and roles

The landing page has two account entry points: **Player** and **Business**. Both sign in
through `/app`; the account role decides which dashboard opens.

| Account | Sees |
| --- | --- |
| **Player account** | Their own dashboard, orders, marketplace, store and battle pass. No server controls; checkout is locked to their own linked player. |
| **Business account** | Business dashboard, overview, players, marketplace, orders, store, economy, kits, battle pass, protection, events, teleports, giveaways, public page, KOBAbot and settings. Every write is allowed. |

The stored account role remains `owner` for the Business account, and `player` for the
Player account, so existing sessions, owner checks and `OWNER_EMAILS` keep working. KOBAbot
is managed from the Business dashboard rather than being a third account type.

Sign-in is account based — there is no role picker and no Discord server ID on the form. Accounts can be created or opened four ways:

| Method | How it works |
| --- | --- |
| **Discord** | OAuth2. Set `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` and add `<origin>/api/auth/oauth/discord/callback` as a redirect in the Discord developer portal. |
| **Xbox** | Microsoft identity OAuth2. Set `XBOX_CLIENT_ID` and `XBOX_CLIENT_SECRET` from an Azure app registration, redirect `<origin>/api/auth/oauth/xbox/callback`. |
| **Email** | Register with an email address and a password (8+ characters). A permanent player KOBAid is generated for the account. |
| **Password** | Sign in to an existing email account. |

Choose **Business account** on the sign-up screen to open the owner dashboard, or list more owners in `OWNER_EMAILS` (comma separated). The Business dashboard takes a guild ID when `KOBABOT_GUILD_ID` is not set, instead of asking for one at sign-in. Every account gets a KOBAid when it is created: `P` plus eight unambiguous characters for players, or `B` plus eight for Business accounts. It is shown read-only on the dashboard and cannot be edited, replaced or removed — there is no API or UI for changing it.

On the first sign-in, a two-step setup wizard asks every account to choose its play region before the dashboard opens: **North America** (New York / Miami / Los Angeles), **Europe** (Frankfurt / London), **Oceania / Australia** (Sydney), or **Asia & South America** (Singapore / São Paulo). The choice is stored on the account as `region`, returned in the session, and shown as a regional tag on the player and owner profiles. `POST /api/auth/region` validates and saves it; the wizard cannot be skipped from the UI.

Set `APP_ORIGIN` (for example `https://dash.example.com`) in production so OAuth callbacks and the session cookie use the public origin; locally it defaults to the request host. Passwords are stored as salted scrypt hashes in `data/db.json`; sessions are HttpOnly cookies held in memory, so restarting the dashboard signs everyone out. They expire after seven days and are marked `Secure` on HTTPS, and sign-in attempts are throttled after repeated failures. The role checks are enforced server-side: actions return 403 to a player session and 401 without a session. `/api/state` requires a session, never serialises account records, and a player only receives their own player row, orders, kills, bounties and profile images; the bridge passthrough is limited to their own `players/:kobaId` path. Browser writes must match the full request origin (scheme, host and port), and `/api/bot/heartbeat` requires `BOT_HEARTBEAT_SECRET`; without it the endpoint returns 503 instead of accepting anonymous heartbeats. Account emails are unverified and there is no password reset yet. Resend handles inbound alias forwarding (see **Email routing**), but outbound transactional flows are not wired yet; the Discord/Xbox buttons are disabled and explain what to configure until their credentials are present. A signed-in email/password account can attach Discord (or Xbox) from **Link console** without creating or switching accounts; an email match during OAuth sign-in is never used to merge accounts. Console ownership is not self-asserted: the dashboard starts a KOBAbot link attempt, the bot checks the Xbox/PlayStation identity, and the account KOBAid is confirmed by Discord DM.

## KOBAid and console linking

A KOBAid is generated server-side at registration (`P` or `B` plus eight characters from the bot's unambiguous alphabet), checked for uniqueness and stored on the account. It identifies the account to KOBAbot and is displayed permanently on **Link console** and the player hero. The old self-service KOBAid endpoint and form are gone, so a player cannot point their dashboard at someone else's ID.

Players link a console from **Link console** → choose Xbox or PlayStation and enter the exact gamertag / PSN online ID:

- **Xbox** — the dashboard starts a KOBAbot link attempt with the signed-in Discord ID. The player joins the server and sends the quick-chat phrase KOBAbot returns; the bot checks the console chat feed for that gamertag and phrase.
- **PlayStation** — KOBAbot returns a random quick-chat phrase (`Hello`, `Thanks`, `Wait`, and so on). The player sends it in game within ten minutes; the bot checks the console chat feed for that PSN ID and phrase.

After either console is proven, KOBAbot DMs the player for their KOBAid. If they do not have an account yet, the DM includes the site link, where registration generates one automatically. This is the same verification KOBAbot's own `/link` command uses.

Each platform is verified once and stored separately, so one account can link both Xbox and PlayStation. The newest verified console is the primary identity for delivery; the other remains visible on the profile. KOBAbot migration `049_multi_console_links.sql` keeps one row per platform instead of replacing the first link. The dashboard polls the attempt and stores both verified platforms and gamertags on the account. This needs a Discord-linked dashboard account (the DM), the bot in the guild, DMs open from server members, and the bridge + bot API configured below.

KOBAbot verifies KOBAids against these dashboard endpoints, protected by `BOT_API_SECRET`:

```
GET /api/profile/bot/discord/:discordId
GET /api/profile/koba-id/:kobaId/verify
Authorization: Bearer <BOT_API_SECRET>
```

They return `{ ok, kobaId, displayName, username, discordIds, xbox }`. Xbox entries may have `xuid: null` when the console was verified through the quick-chat flow; KOBAbot then uses the verified gamertag for its one-click link. The Discord ID is what proves the profile belongs to the person replying in the DM; a KOBAid alone can never attach someone else's console.

## Profile images

Both the Business dashboard and the player dashboard have a banner and avatar editor. Picking a file opens a crop dialog: drag to reposition, zoom to fill, then save. Avatars export at 512 × 512 (1:1) and banners at 1600 × 640 (5:2), as WebP. The server validates the data URL, caps the decoded image at 2 MB, and writes a content-hashed file to `data/uploads/` before storing its path in `data/db.json`.

Old uploads are pruned automatically: unreferenced files are removed at startup and by a sweep every 15 minutes, and files replaced by a new upload are removed after `UPLOAD_GRACE_MINUTES` (default 15) so in-flight uploads are never deleted. Referenced images are never touched. Uploaded files are served with an immutable cache header because their names are content hashes.

## Entity Tools

The Business dashboard's **Entity Tools** page spawns entities, schedules respawn groups, saves locations and runs the Bridge, House, Apache, Node Sign and Colosseum builders. Every control shows the exact RCON command before it can be sent, and builders, teleports and spawns require the confirmation checkbox; the server rejects those actions without `confirm: true`.

- **Routing** — manual actions and the auto-respawn scheduler send through KOBABot's `/v1/guilds/:id/console` bridge, which accepts only `spawnentity`, `build.*`, `nodesign`, `teleport` and `entity.delete` lines. Without `BRIDGE_SECRET` or a connected Discord server the commands stay in the local RCON log, and the page shows **Local simulator**. Scheduled respawns save their timers before delivery, so a restart does not fire the same group twice.
- **Ownership** — each spawn records a tracked `entityId`, its owner, who ran it and whether it is live or removed. **Delete** on a recent spawn and **Delete spawned** (optionally for one player) send `entity.delete "<id>"`; the row is marked removed only after the bridge confirms delivery. In Local simulator (no bridge or no connected server) it is removed immediately, matching the RCON log. Once a bridge is configured, a failed delivery reports an error and keeps the row live, so an entity that still exists in game is never silently forgotten and the delete can be retried. Rows are reserved before the awaited delivery, so a second click, another tab or an overlapping cleanup cannot queue the same `entity.delete` twice. If a cleanup is only partly delivered, the accepted rows are marked removed, the rest stay live, and the message reports the split. Undelivered rows are marked **delete pending**: the dashboard retries them every minute and again as soon as a bridge health probe succeeds, up to five automatic attempts, in batches of five rows (override with `KOBA_DELETE_RETRY_BATCH`). The spawn list has **Retry** and **Retry pending** buttons for an immediate resend and shows separate automatic/manual attempt counts. Pending rows, their counters and the guild they were queued for persist in `data/db.json`, so a restart does not lose them; the owner bridge card shows a pending-delete badge. A player can hold 12 live spawned entities at once; further spawns and auto-respawns are refused until one is deleted.
- **Moderators** — a linked player whose console account has in-game admin (`auth` 2 or higher) gets the Entity Tools page and may spawn, build, warp, save locations and respawn their own saved groups and builds. Another player's records, deleting, scheduling, presets, catalog sync and settings stay owner-only.
- **Presets** — **Export preset** downloads respawn groups, locations, builds and the Dial-a-Ride setup as JSON; **Import preset** merges one back, skipping unknown entity names, existing names and byte-for-byte duplicate builds (including duplicates inside the file), and keeping imported builds dormant.
- **Live catalog** — KOBAbot reads the server plugin's entity list from `kobabot/data/entity-catalog.json` (or `KOBA_ENTITY_CATALOG`) at `GET /v1/guilds/:id/entity-catalog`. **Sync catalog** on the page stores it as the active list; without it the bundled catalog is used and the badge says `bundled`.

```json
{
  "syncedAt": 1764000000000,
  "entities": [{ "name": "Medium Palm Tree", "group": "Trees" }],
  "vehicles": ["2 Module Car (Premade)"]
}
```

## Wiring the dashboard to KOBAbot

KOBAbot ships a loopback HTTP bridge (`kobabot/src/services/bridge-server.js`) with the controls its own site uses. The dashboard talks to it server-side; the shared secret never reaches the browser.

```sh
# bot side (kobabot/.env): 24+ characters
BRIDGE_SECRET=...

# dashboard side — same value, then restart the dashboard
BRIDGE_SECRET=... npm run dev
# optional: KOBABOT_BRIDGE_URL=http://127.0.0.1:8791  KOBABOT_GUILD_ID=<discord id>

# bot side (kobabot/.env): KOBAid/Discord verification
SITE_API_URL=http://127.0.0.1:8787
BOT_API_SECRET=...

# dashboard side: same BOT_API_SECRET, so KOBAbot can verify KOBAids
BOT_API_SECRET=...

# dashboard and bot: required for the demo bot's heartbeat
BOT_HEARTBEAT_SECRET=...
```

Set or rotate these interactively — secrets are masked, keys are replaced in place with mode 600 (including `export KEY=` lines, collapsing duplicate definitions), and blank input keeps the current value:

```sh
npm run env:setup      # Stripe key, webhook secret and price IDs, Xbox pair, Discord token
npm run env:check      # validate .env and kobabot/.env without printing values
npm run env:check -- --strict
```

`env:check` catches a Stripe secret without its webhook secret or `price_…` IDs,
product IDs pasted into price fields, half an OAuth pair, `BRIDGE_SECRET` or
`BOT_API_SECRET` that differ between `.env` and `kobabot/.env`, duplicate keys,
placeholder values and world-readable env files. It notes `SAFE_BROWSING_API_KEY`
because no code reads it yet. Without a `.env` it warns and passes, since the
dashboard can run on demo defaults.

What is wired today:

- **Business dashboard** — bridge status (secret, guild, plan, member count, real command/panel counts), game servers with RCON/player/wipe state, `/doctor` health checks with one-click fixes, server setup presets, and **every settings section the bot exposes to its site** (`/config`), rendered from the bot's schema and saved back with `PUT /v1/guilds/:id/config/:section`.
- **Player dashboard** — `GET /v1/players/:kobaId` for every linked server (wallet, bank, level, streak, K/D, playtime, battle-pass tier) and `POST /v1/players/:kobaId/daily/:guildId` for the daily claim.
- **Shop** — `GET /v1/guilds/:id/shop` for products and 30-day sales, `POST .../shop/toggle`, `GET .../shop/catalog` for the game item picker, and `POST`/`PATCH`/`DELETE .../shop/products` for create, edit and delete.
- **Wipes** — `GET /v1/guilds/:id/wipes` for profiles, schedule and timezone, plus `POST` create, `PATCH` edit (date, interval, countdowns, restart command/delay, auto restart), `DELETE`, and `POST .../wipes/:id/run` with `{ confirm: true }`.
- **Giveaways** — owners get a **Giveaways** view: `GET /v1/guilds/:id/channels` fills the channel picker, `GET`/`POST /v1/guilds/:id/giveaways` lists and creates a prize/winners/duration giveaway, and `POST .../giveaways/:id/end` closes it and draws the winners. KOBAbot posts the Discord message and collects entries.
- **Console linking** — `POST /v1/guilds/:id/links` starts an attempt for a Discord user (`platform`, `gamertag`), `GET .../links/:userId` returns its stage/emote plus any verified link, and `DELETE .../links/:userId` cancels it. The dashboard exposes these as `/api/link/start`, `/api/link/status` and `/api/link/cancel`; the bot still performs the DM and console verification.
- **Passthrough** — `/api/bot/<path>` proxies to the bot's `/v1/<path>` with owner-only writes and `GET`/`POST`/`PUT`/`PATCH`/`DELETE` forwarded, so the remaining bridge areas (coins, bounties, moderation, announcements, onboarding, giveaways, polls, setup) can be called without another backend change.

Without a bot running the UI says so and links to the setup steps instead of failing silently. For development there is a test double:

```sh
npm run mock:bridge     # serves the same routes on 127.0.0.1:8791
```

## KOBAbot (the real bot) — `kobabot/`

This is the production KOBAbot from `kobabot-official.zip`: Discord.js v14, SQLite,
WebRCON telemetry, economy/casino, panels, tickets, licensing and a developer console.
It is independent of the demo dashboard in this repo — the dashboard is the visual
control surface prototype, this is the bot that actually talks to Discord and RCON.

```sh
cp kobabot/.env.example kobabot/.env
# fill in DISCORD_TOKEN, DISCORD_CLIENT_ID, DEVELOPER_IDS
npm run kobabot:install      # already done here
npm run kobabot:migrate      # creates kobabot/data/kobabot.db
npm run kobabot:deploy       # register slash commands (DEV_GUILD_ID = instant)
npm run kobabot              # start the bot in the foreground
```

In production run it as a systemd user service instead of pm2:

```sh
pm2 delete kobabot && pm2 save      # stop the old pm2 copy first
./scripts/install-kobabot-service.sh
systemctl --user status kobabot.service
journalctl --user -u kobabot.service -f
```

The installer writes `~/.config/systemd/user/kobabot.service` with
`WorkingDirectory` set to the bot checkout, reads its `.env`, restarts on failure,
and enables lingering so it starts at boot. On another host, point it at the bot
directory: `KOBABOT_DIR=/home/haygnky/kobabot ./scripts/install-kobabot-service.sh`.

Health check (reads the bot `.env` and never prints the token):

```sh
npm run bot:health                                  # kobabot/.env
npm run bot:health -- --env /home/haygnky/kobabot/.env
npm run bot:health -- --json --require-bridge       # fail when the bridge is down
```

The bridge exposes `GET /v1/health` (bearer secret) with bot tag, guild count,
gateway ping, uptime and plugin-catalog availability; the dashboard includes the
same object in `GET /api/bot/status` as `health`.

For a live deployment, after the Plesk cutover:

```sh
npm run smoke:live                       # https://koba.games
npm run smoke:live -- --url https://koba.games
KOBA_SMOKE_EMAIL=owner@example.com KOBA_SMOKE_PASSWORD=… npm run smoke:live
```

It checks `/api/health`, the landing page, `/app`, the public tools, 404s, signed-out
`401`s and, when credentials are set, sign-in, the session cookie and `/api/state`.
A site still serving static hosting fails with a clear pointer at `/api/health`.

Requires Node 22+ (it uses `node:sqlite`). Verified on Node 22.23.5: structure check
passes (63 commands, 111 top-level entries, 56 components, 58 panels) and the runtime
smoke suite passes 405/405. Without credentials it exits with
`Missing required environment variables: DISCORD_TOKEN, DISCORD_CLIENT_ID`.

Note: the package's `npm run dashboard` script points at `dashboard/server.js`, which is
not included in this archive (that is the separate site bundle), so that one script
cannot run from here.

## Lightweight demo bot — `bot/`

The small `bot/` package is the bridge used by this dashboard's Discord page: it
heartbeats to `/api/bot/heartbeat`, polls the kill feed and mirrors the ten demo slash
commands. It is not the production KOBAbot.

```sh
cd bot
npm install
cp .env.example .env
# fill in DISCORD_TOKEN, CLIENT_ID, (GUILD_ID for instant commands)
npm start
```

Start it from the repo root with `npm run bot` instead if you prefer. `DRY_RUN=1`
connects to the dashboard API and heartbeats without logging into Discord.

Slash commands: `/server`, `/players`, `/stats`, `/leaderboard`, `/killfeed`,
`/bounty`, `/give`, `/kit`, `/event`, `/say`. Moderation commands require the
Manage Server permission.

## Killfeed editor and checks

The **Killfeed Templates** view edits the guild, regional and global layouts with
Helios/KOBA token autocomplete, local draft fallback and Discord-markdown preview.
**Share token list** uses the native share sheet when available and otherwise
copies the full token list. **Send test kill** posts the current layout to the
configured guild killfeed channel through KOBAbot; it does not need a real PvP
event.

```sh
npm run killfeed:check   # authenticated save, read-back and test-kill route
npm run identity:check   # two console links + dashboard trial activation
npm run plan:check       # landing copy vs plans.js
npm run flows:check      # delete delivery, cleanup, preset dedupe and permissions
```

`killfeed:check` starts the mock bridge and a throwaway dashboard, registers a
Business account, saves a template through the authenticated bridge passthrough,
reads it back and sends a test kill. It never touches `data/db.json`.
`identity:check` uses a temp database and verifies the Xbox + PlayStation session
shape plus `POST /api/plan/trial` against a mock bridge.
`flows:check` boots a throwaway dashboard and fake bridge and drives the real
`/api/action` routes as an owner and a player. It asserts that a delete only marks
the row removed after the bridge accepted `entity.delete`, a failed delivery
leaves the row live and reports the error, cleanup sends only `entity.delete` for
live rows, presets import once and round-trip without duplicates, and player
writes are refused. `.github/workflows/koba-ci.yml` runs it together with the env
preflight on every push and pull request.

## What's inside

| Area | Features |
| --- | --- |
| Business dashboard | KOBAbot bridge status, game servers, health checks with fixes, setup presets and every bot setting |
| Shop | Products, open/closed toggle, 30-day sales and top sellers, game-catalog picker, create/edit/delete |
| Wipes | Wipe profiles per server, schedule in the server timezone, countdown alerts, restart command/delay, run now |
| Giveaways | Owner-only prize/winners/duration giveaways posted by KOBAbot, live entry counts, channel picker, end-and-draw winners |
| Public page | Owner-built public server page with draft/publish snapshots, avatar/banner uploads, social links, and store, marketplace and clan sections |
| Player dashboard | Permanent KOBAid, first-run region setup, console link verification, wallets, level/streak/K/D, linked servers, daily claim, own orders |
| Profile images | Owner + player banner/avatar, crop and zoom before saving, WebP export, orphan pruning |
| Overview | Live RCON console, kill feed, activity chart, system switches |
| Players | Search/filter, auth levels, stats, kick/ban/mute/prison, coin + kit grants |
| Marketplace | Player-facing storefront: category chips, search, sort, cart drawer, coin checkout |
| Orders | Delivery queue with deliver/refund, coins spent and average order value |
| Economy | Earn rates, boost multipliers, manual awards, bounties, leaderboard |
| Kits | Dashboard kit manager plus a public no-login Kit Builder at `/kit-builder` (7 Gear / 24 Inventory / 6 Belt slots, console commands, local saves and share links) |
| Battle Pass | Free + VIP tracks, 20 tiers, claim counters, reset |
| Store | Coin/real-money items, limits, featured items, vouchers, Stripe placeholder |
| ORP & SRP | Offline protection zones, audit log, clickable weekly schedule |
| Events | CTZ / TDM / KOTR scheduler with prize pools |
| Teleports | Home, team, Dial-a-Ride, portals, cooldown manager |
| Discord | Bot status, channel config, 13 community modules, command reference |
| Settings | RCON connection, all feature switches, granular wipes, audit log |

## Layout & design

Mobile-first shell: a sticky app bar with a slide-in navigation drawer on phones/tablets,
and a bottom tab bar (Home, Players, Market, Orders, More). Desktop keeps the full
sidebar. The shared light theme uses a white canvas, black type and `#F80801` red accents;
the red gradient is reserved for active navigation, primary buttons, checked switches and
selected chips. `public/tokens.css` holds the shared tokens and `public/theme.css` applies
the identity across the landing page, dashboards, Kit Builder and public server pages.
Tables scroll horizontally on small screens and drop secondary columns below 720px;
modals become bottom sheets on phones.

## Architecture

- `server.ts` — Node HTTP server: public landing + Kit Builder, static files, JSON API
  (`/api/state`, `/api/action`, `/api/kit-catalog`, `/api/bot/heartbeat`), and a 5s
  simulator that advances playtime, wallets, kills and events.
- `catalog.ts` / `catalog.json` — the imported 1,203-item Rust catalogue (names,
  shortnames, categories, stack sizes, local icons, remote icon source URLs and Gear
  eligibility) shared by the dashboard and the public Kit Builder (`GET /api/kit-catalog`).
- `scripts/import-item-icons.mjs` — resumable icon importer for `public/assets/items/`.
- `seed.ts` — initial server/player/kit/store data.
- `public/tokens.css` — one shared source for brand, surface, type and radius tokens.
- `public/` — landing page, dashboard and Kit Builder; vanilla ES modules, no build step.
- `bot/` — Discord bot (discord.js) using the same API.

## Going live

The game server is simulated. Replace `simulateTick()` in `server.ts` with a
Nitrado/GPortal RCON client and emit the same events (`log`, `db.kills`,
`db.players`); the API, dashboard and bot don't change. Store checkout reports
"Stripe not connected" until a real payment key is wired server-side.


## Staff dashboard (admin.koba.games)

`admin.ts` answers every request whose host starts with `admin.` (`admin.koba.games`,
or `admin.localhost:8787` locally); the customer site never answers there and the staff
routes never answer on the customer host. The UI lives in `admin-ui/`.

- **Sign-in:** Discord only, with two-factor on the Discord account. The level comes from
  the staff member's roles in `ADMIN_GUILD_ID`, read through KOBAbot's bridge, and is
  checked again every minute. If the bot cannot answer, sign-in and staff pages fail closed.
  `ADMIN_SUPERADMIN_IDS` bootstraps the first superadmin before roles exist.
- **Session:** its own `koba_admin` cookie (HttpOnly, SameSite=Strict, 8 hours, host-only).
  Blocking, unblocking and changing undelivered email need a sign-in from the last 30 minutes.
- **Levels:** support (accounts, plan status, quote leads, notes), mod (no emails or billing;
  temporary blocks up to 30 days), admin (permanent blocks, undelivered email, audit log),
  superadmin (everything).
- **Audit log:** every sign-in, account view and change, with the reason, in `db.adminAudit`.

Set it up: add `admin.koba.games` in DNS and Plesk (proxying to the same app), set the
`ADMIN_*` values in the env file, register `https://admin.koba.games/api/admin/auth/callback`
as a Discord OAuth redirect, then `npm run admin:check`.

## Artwork and licences

The code is MIT. Bundled art is separate, and each pack records its terms in a `SOURCE.txt`
or licence file next to the files:

| Folder | What it is | Terms |
| --- | --- | --- |
| `kobabot/assets/fonts` | Inter, used in drawn images | SIL Open Font License 1.1 |
| `kobabot/assets/items`, `public/assets/items` | Rust item icons | Rust artwork © Facepunch Studios / Double Eleven; used to identify items, no affiliation |
| `kobabot/assets/vector-ranks` | Vector Ranks Pack, RhosGFX | CC0 1.0 |
| `public/assets/badges` | KOBA's badge set, drawn as SVG; `ranks/` comes from the pack | CC0 for `ranks/`, project artwork otherwise |
| `kobabot/assets/cards` | Playing-card faces and tables, natomarcacini | CC0; the Colour Clash faces and card back are drawn by the bot (project artwork) |
| `kobabot/assets/dice` | — | Removed; the dice are drawn by the bot (project artwork) |
| `public/assets/streaks` | Streak badges | Generated by `kobabot/scripts/generate-streak-badges.js` (project artwork) |
| `kobabot/assets/clan-ranks`, `public/assets/clan-ranks` | Clan rank icons | Supplied by the project owner; no third-party licence recorded |
| `kobabot/assets/app-previews` | Screenshots of KOBA's own app screens | Project artwork |

The Roulette, Lucky Box and prize-chest GUI packs are not shipped: their terms could not be
confirmed, so those panels draw themselves with plain shapes. The dice, the reward calendar
and the tier track are drawn the same way, on the site and in the React Native app under
`mobile/rivals` (its spin wheel and prize icons are drawn with `react-native-svg`).
`catalog.json` carries no third-party image URLs either — `npm run icons:import` copies only
local icons, and `npm run check` fails the build if a remote image ever returns.

Owners can still drop their own art into `kobabot/assets/roulette` (wheel trim: glow, plate,
inner shadow, winning pocket, button, pocket background and border) and the games will use
it automatically.

## License

MIT — see [LICENSE](LICENSE). KOBAbot (`kobabot/`) is free to download, run and self-host; the
platform docs in `kobabot/DEPLOY.md` cover installing it on your own VPS.
