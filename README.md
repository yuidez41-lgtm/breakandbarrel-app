# Break & Barrel — POS + Billiards Table Timer

Offline-first installable web app (Next.js 15 + TypeScript + Tailwind) for Break & Barrel Billiards and Resto Bar.

## What is switched on
Tables, Orders, Bookings and Shift are on (flags in `src/lib/features.ts`). A shift must be open to take payment. Stock (recipes, wastage, variance) and Sales > Profit are included; see [docs/HANDOVER.md](docs/HANDOVER.md). Navigation is a sidebar on tablets and computers, a bottom bar on phones.

## Time charge
At least 1 hour (₱150), then by the minute (₱2.50), with no free minutes. Editable per rate plan in Settings.

## Setter and kitchen
- Setter (racks the balls) signs in and sees only the tables calling for them and the tables in play.
- `/kitchen` is a full-screen order board for the kitchen (Food), with a Drinks tab (`/kitchen?station=bar`). The kitchen login shows the same board.
- Table tablets have call buttons (rack, waiter, bill). Each can be used again only after 1 minute; orders are at least 20 seconds apart. Menu items show a photo only if one is added in Settings > Menu.

## Staff alerts
A call shows a card on the signed-in waiter, cashier and manager devices (rack calls: setter, cashier, manager) and rings until someone taps "I'm on it"; the guest then sees who is coming. Orders marked ready also alert them. Tap "Turn on alerts" on each phone for vibration and notifications. The app must stay open (it can be in the background; some phones still put it to sleep). iPhones do not vibrate for web apps.

## Table tablets (`/kiosk`)
Open `/kiosk` on the tablet and pick its table once (or open `/kiosk?table=3`). Guests choose Dine in or Take out and order; the order goes straight to the bar and kitchen queue and the staff screen beeps. If the table clock has not started, the order waits as a tablet tab and moves onto the session when it starts. To leave the menu: press and hold the logo, then enter a manager PIN. Use the tablet's screen pinning so guests cannot leave the page. Note: a tablet holds a copy of the shop data, like any other synced device.

## Sync on Vercel
Vercel needs a store to share data between devices (a custom name prefix on the store variables is fine):
1. Vercel project > Storage > add **Upstash Redis** (free plan) and connect it to the project.
2. Settings > Environment Variables: add `BB_SYNC_KEY` (a long password). Without it, sync stays closed.
3. Redeploy.
4. Enter the key in Settings > Business > Device sync. **Do the device whose data you want to keep first**: it fills the store, and every later device takes that copy.

Devices check for changes every few seconds (slower when idle, paused when the screen is hidden) and need internet. Many devices running all day can pass the free limits; check usage in Upstash and Vercel. Without the store, a Vercel deployment stays "this device only" and the badge says "Not syncing". For the real shop, a shop PC running the server is free and works without internet.

## Run
    npm install
    npm run dev      # http://localhost:3100 (see .claude/launch.json) or default :3000
    npm run build && npm start

Demo PINs: owner 1234 · manager 2222 · cashier 1111 · waiter 3333 · setter 4444 · kitchen 5555 (change in Settings > Staff).

## What's built (Phase 1 MVP)
- Floor with 10 live table timers (open time / prepaid blocks, pause, extend, transfer, end, void), ending-soon + overtime states, sound alerts at 10/5 min
- Billing engine from timestamps (never a ticking counter): minimum, rounding, grace, rate snapshot per session
- POS: menu by category, stock, send to bar/kitchen, walk-in tabs, void with reason (manager PIN)
- Checkout: combined bill, SC/PWD/custom discount, split calculator, cash/GCash(ref)/card; receipt with logo, cash received, change, dine in / take out, pause and removal reasons and an optional message
- Prepaid tables can be paid up front and keep playing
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
- Table merge, happy-hour auto rate switching mid-session
- LORE tenant integration, online presence (GBP/website)

## Accounts, devices and the Android app
- Staff sign in with a username and password (Settings > Staff). Until a password is set, the person's PIN works as the password: set real ones before opening.
- Settings > Business > Connect another device shows a QR code that opens a screen already connected.
- Settings > Payments sets what the shop accepts (GCash with its QR, card brands).
- Kitchen tablet (/kitchen): order tickets, plus the menu with "Sold out" and PIN-protected editing.
- Table tablets can run the Android app in `android/`.

## Connecting devices
- The live site needs the database variables (added by Upstash) and `BB_SYNC_KEY`, ticked for **Production** only. Only the production deployment of `main` opens the database.
- First time: the owner types the sync key once, then gives each account a password of 8 characters or more.
- After that, signing in on a new device connects it. Five wrong tries block the account for five minutes. Changing or deleting an account signs its devices out.
- Tablets, kitchen and TV connect by QR code (Settings > Business).
