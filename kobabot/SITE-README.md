# KOBAbot Site Bundle

This archive contains the public site and dashboard runtime:

- `dashboard/public/landing.html` and its landing assets
- the main dashboard, owner hub, administrator hub and player/staff hubs
- white-label branding and the giveaway portal/admin pages
- the KOBA brand assets (`assets/koba-*.png`) and the dashboard icons generated from them
- the real product screenshots and dashboard walkthrough in `dashboard/public/showcase/`
- `dashboard/server.js`, the `src/` runtime it imports, package metadata and migrations

Run it:

```bash
npm install
npm run dashboard
```

Open `http://127.0.0.1:4173/landing` for the public page and `http://127.0.0.1:4173/` for the dashboard. Set `DASHBOARD_PASSWORD` in the environment before exposing the dashboard.

No `.env`, database, logs, dependencies or secrets are included. The database is created at `DATABASE_PATH` (default `./data/kobabot.db`). The full Discord bot and its game artwork are packaged separately as `kobabot.zip`.
