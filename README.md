# Break & Barrel — POS + Billiards Table Timer

Offline-first installable web app (Next.js 15 + TypeScript + Tailwind) for Break & Barrel Billiards and Resto Bar.

## Current launch scope: billiard tables only
Orders (food, drinks, kitchen queue, menu), Bookings and Shift are switched off in `src/lib/features.ts` and show an "under construction" screen. Set a flag to `true` to bring one back. While Shift is off, payments need no open shift. Navigation is a top bar: Tables, History, Sales, Settings, Coming soon.

## Demo link on Vercel
A Vercel deployment runs in "this device only" mode: each browser keeps its own data and nothing syncs between devices (the sync server needs one long-running process). Use the PC or a droplet for the real shop.

## Run
    npm install
    npm run dev      # http://localhost:3100 (see .claude/launch.json) or default :3000
    npm run build && npm start

Demo PINs: owner 1234 · manager 2222 · cashier 1111 · waiter 3333 (change in Settings > Staff).

## What's built (Phase 1 MVP)
- Floor with 10 live table timers (open time / prepaid blocks, pause, extend, transfer, end, void), ending-soon + overtime states, sound alerts at 10/5 min
- Billing engine from timestamps (never a ticking counter): minimum, rounding, grace, rate snapshot per session
- POS: menu by category, stock, send to bar/kitchen, walk-in tabs, void with reason (manager PIN)
- Checkout: combined bill, SC/PWD/custom discount, split calculator, cash/GCash(ref)/card, change, printable receipt
- Shifts: open/close, cash in/out, X report, Z report with variance
- Reports: sales, payment mix, 7-day chart, hourly usage heatmap, per-table revenue, top items, bill history/void
- Reservations + waitlist, bar/kitchen display, TV wall (/tv), roles + PIN login, audit log, editable rates/menu/staff
- PWA manifest + service worker (offline)

## Multi-device sync (built)
- Every device saves locally first, then syncs through the server (`src/server`, `/api/sync/*`). Changes are small per-record ops over Server-Sent Events, so two devices working on different tables or orders never overwrite each other.
- Offline: changes queue on the device (the badge shows "Offline · n waiting") and send automatically on reconnect.
- Table timers use a server-synced clock, so phones with a wrong clock still show the right time.
- Server data is persisted to `data/db.json` (`BB_DATA_DIR` to change). Set `BB_SYNC_KEY` to require a key; enter the same key in Settings on each device.
- Deploy: `docker compose up -d --build` (Dockerfile, Caddy HTTPS; edit the domain in `Caddyfile`). Untested on a real droplet yet.
- Known limits: if two devices edit the very same record at the same instant, the last one wins (e.g. two cashiers selling the last bottle of the same beer: stock can be off by one). Bill numbers can repeat if two devices check out within the same second.

## Barrel Agent (built)
Windows helper in `agent/` (Rust, 1.6 MB, runs without a window). Prints receipts straight to a USB/Bluetooth thermal printer, opens the cash drawer, and switches table lights (Tasmota, Shelly or custom URL relays) so each light follows its table session. See `agent/README.md`. To install on the cashier PC: run `agent/dist/install.ps1`, paste the token it copies into Settings > Barrel Agent.
Tested here: every agent endpoint, token protection, browser pairing, light on/off following sessions (against a stand-in relay), listing real Windows printers. Not tested: a physical thermal printer, cash drawer, or real Wi-Fi relay.

## Admin look
Overview page (live KPIs, live tables, sales chart with hover, payment mix, top sellers, alerts, shift, activity), pool-table cards, Lucide icons, no emoji. The logo is a vector recreation (`src/components/Logo.tsx`); replace it with the original artwork once you have the file.

## Brand and history
- Real logo artwork lives in `public/brand/` (neon sign for the login, a white cut-out for the sidebar and TV, a mark for icons). The cut-out was made from the supplied photo version; replace `logo-white.png` with the designer file when you have it.
- History page: every table session with customer, times, mode, bill and orders; views by table and by customer.
- Daily reports: month calendar shaded by sales, with a full report for any selected day (CSV export for the day and month).

## Not yet (next phases, per plan)
- MongoDB instead of the JSON file (swap `src/server/state.ts`)
- Table merge, happy-hour auto rate switching mid-session, prepaid payment up front
- LORE tenant integration, online presence (GBP/website)
