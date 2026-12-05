# Deploying KOBAbot

A runbook for putting KOBAbot on a Linux host and keeping it running. Written for the GoDaddy VPS
(`208.109.39.224`, Ubuntu 24.04) but the steps are the same on any Debian/Ubuntu box with root or a
systemd user unit.

Placeholders used below:

- `<user>` — the SSH account that owns the bot.
- `<dir>` — the install directory, e.g. `/home/<user>/koba-site-and-bot/kobabot`.
- `<bot-user-id>` — the bot application's user ID (Developer Portal → General Information).

## 1. Prerequisites

```bash
node -v      # must be >= 22.5.0 (22.23.x is what this repo is tested on)
npm -v
git --version
```

If Node is missing, install it from NodeSource rather than the distro package:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
```

A cPanel/WHM VPS sometimes gives a jailed SSH account where `sudo`, `systemctl` and `docker` are
refused. Check with `id` and `sudo -n true`: if both fail, either ask GoDaddy support for a
non-jailed (root) SSH account, or use **cPanel → Software → Setup Node.js App** and point it at
`<dir>/src/index.js` — that gives you a managed passenger process instead of systemd.

## 2. First install

```bash
git clone https://github.com/smking89/koba-site-and-bot.git ~/koba-site-and-bot
cd ~/koba-site-and-bot/kobabot
git checkout freebuff/kit-panels-binds-and-killfeed-fix   # open mode, plan commands, docs
npm ci --no-audit --no-fund
```

The repo must be public for an unauthenticated clone. If it is private, either make it public
(GitHub → Settings → General → Danger Zone → Change visibility) or clone with a token:
`https://<token>@github.com/smking89/koba-site-and-bot.git`, then delete the token from
`.git/config` afterwards (`git remote set-url origin https://github.com/...`).

## 3. Environment

```bash
cp .env.example .env
chmod 600 .env
```

Fill in at minimum:

| Variable | Notes |
| --- | --- |
| `DISCORD_TOKEN` | Bot token from the Developer Portal. |
| `DISCORD_CLIENT_ID` | Application ID. |
| `DEVELOPER_IDS` | Comma-separated Discord user IDs allowed to run `/dev`. Without it `/dev` is unusable. |
| `DATABASE_PATH` | SQLite file, default `./data/kobabot.db`. Keep it on disk that persists. |
| `KOBABOT_PRIVATE` | Leave unset (or `false`). `true` puts the bot back into invite-only mode. |

RCON servers are added in Discord (`/server manage`), not in the env file. Never commit `.env`,
and never paste tokens into chat or issue trackers.

## 4. Database and slash commands

```bash
npm run migrate        # creates/updates the SQLite schema
npm run deploy         # registers slash commands with Discord
npm run deploy:global  # same, but publishes globally even when DISCORD_DEV_GUILD_ID is set
```

`deploy:global` is the one to use when the bot should work in every server: it ignores
`DISCORD_DEV_GUILD_ID` and clears the guild copies of the commands so nothing appears twice.

`npm run deploy` registers globally by default; Discord can take up to an hour to propagate the
first time. If `DISCORD_DEV_GUILD_ID` is set in `.env`, the script registers the commands only in that
guild (instant, and startup logs "development mode"); remove the variable and deploy again when the
bot should work in every server, because guild-scoped commands do not follow the bot elsewhere. Re-running it after an update is what makes changes to command names and options
visible.

## 5. Run it as a service

Create `/etc/systemd/system/kobabot.service` (as root):

```ini
[Unit]
Description=KOBAbot
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=<user>
WorkingDirectory=<dir>
ExecStart=/usr/bin/node src/index.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production
EnvironmentFile=<dir>/.env

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now kobabot
sudo systemctl status kobabot --no-pager
sudo journalctl -u kobabot -f        # live logs
```

Without root, run it under pm2 instead:

```bash
npm i -g pm2
pm2 start src/index.js --name kobabot
pm2 save && pm2 startup              # prints the command to run with sudo
```

Docker alternative (what the HPE machine uses): `docker compose up -d --build koba`, then
`docker compose run --rm koba npm run migrate` and `docker compose run --rm koba npm run deploy`
after each update. Check the compose labels for the project directory
(`docker inspect <container> --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}'`).

## 6. Verify

```bash
sudo journalctl -u kobabot -n 40 --no-pager
```

The startup log should show the command count (`Loaded N commands…`), the gateway connection, and
no schema errors. In Discord:

1. `/plan` in a server you own — the seat panel opens.
2. `/dev` as an account in `DEVELOPER_IDS` — the developer panel opens.
3. `/dev plan grant user:@someone plan:<pro> duration:<14> servers:<1>` — a trial lands; the
   recipient runs `/plan` to attach a server.

## 7. Update

```bash
cd <dir>
git fetch origin
git checkout <branch-or-commit>
npm ci --no-audit --no-fund
npm run migrate
npm run deploy
sudo systemctl restart kobabot
```

`npm ci` before `npm run migrate` matters: migrations and deploy can use new dependencies. Restart
after deploy so the running process loads the new code.

## 8. Rollback

```bash
git checkout <previous-commit>
npm ci --no-audit --no-fund
npm run migrate        # schema changes are additive; a rollback of code is safe
npm run deploy
sudo systemctl restart kobabot
```

Back up before an update: `cp data/kobabot.db data/kobabot.db.bak-$(date +%F)` (or
`docker compose exec koba cp data/kobabot.db ...`).

## 9. Troubleshooting

| Symptom | Cause |
| --- | --- |
| `Loaded 0 commands` or commands missing in Discord | `npm run deploy` not run, or global propagation still pending (up to 1 h). |
| `/dev` says you are not a developer | `DEVELOPER_IDS` empty or the ID is wrong; restart after editing `.env`. |
| Bot invites are refused / "application is private" | Bot still marked private: set `KOBABOT_PRIVATE` unset/false and confirm the Developer Portal has no private-app flag. |
| `SQLITE_CANTOPEN` | `DATABASE_PATH` points somewhere the service user cannot write. |
| `systemctl` "not found" or permission denied | Jailed cPanel shell — see §1. |
| RCON offline | Wrong host/port/password in `/server manage`; the panel's test button reports the exact failure. |
