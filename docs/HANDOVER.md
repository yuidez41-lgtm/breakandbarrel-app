# Break & Barrel: handover and technical guide

For the owner, and for any developer the owner hires. Setup details of each feature are in [README.md](../README.md).

## 1. What you own and must receive

| Item | Where it is now | How to hand it over |
|---|---|---|
| Source code | GitHub repository `yuidez41-lgtm/breakandbarrel-app` | GitHub > Settings > Transfer ownership to the owner's account |
| Website hosting | Vercel project `breakandbarrel-app` | Transfer the project to the owner's Vercel account, or the owner imports the repository as a new project (section 4) |
| Database | Upstash Redis `breakandbarrel-db`, added through Vercel Storage | Moves with the project if Vercel allows it. Otherwise make a new one and restore a backup (section 6) |
| Sync key (`BB_SYNC_KEY`) | Vercel environment variable | The owner sets a **new** one after the handover, so the previous developer no longer has access |
| Android signing key | `android/release.keystore` and `android/keystore.properties`, on the developer's computer only (not in GitHub) | Give both files privately (USB). Without them the Android app cannot be updated, only reinstalled |
| Domain | `breakandbarrel-app.vercel.app` (free Vercel address) | A custom domain is optional; buy it in the owner's name |

After the transfer, the owner changes every staff password in Settings > Staff and removes accounts that should not exist.

## 2. What it is built with

- Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4, lucide-react icons, qrcode.
- Staff Android app: a small Java wrapper in `android/`. Customers order on their own phones by scanning the table's QR code.
- Barrel Agent: a Windows helper in Rust (`agent/`) for the receipt printer, cash drawer and table lights.

Any web developer who knows React and TypeScript can maintain it.

## 3. How it works

Every device keeps its own full copy of the data in the browser and works from that copy. Changes are sent to the server as small per-record operations, and other devices pick them up every few seconds.

| Folder or file | Content |
|---|---|
| `src/app` | Screens (`/`, `/kitchen`, `/order`, `/tv`) and the sync API (`/api/sync/*`) |
| `src/components` | Interface |
| `src/lib/types.ts` | All data records |
| `src/lib/store.ts` | Every action that changes data, and the activity log |
| `src/lib/billing.ts` | Table time charge |
| `src/lib/inventory.ts` | Stock levels, recipe deduction, variance |
| `src/lib/insights.ts` | Profit, idle tables, kitchen delays, staff activity |
| `src/lib/sync.ts`, `syncClient.ts` | Device to device sync |
| `src/lib/features.ts` | Switches for whole features |
| `src/server` | Access control and storage (Upstash when hosted, a JSON file when self-hosted) |

Stock on hand is never saved as a number. It is worked out from stock records (opening, delivery, losses, counts) minus what each ordered item used, so two devices cannot overwrite each other's deductions.

## 4. Deploying on a DigitalOcean droplet with Cloudflare

1. Ubuntu droplet, 2 GB (building on 1 GB can run out of memory), with weekly backups. Install Docker.
2. Cloudflare: add the domain, an A record to the droplet with the proxy on, SSL set to Full (strict). Add a Turnstile widget for the address.
3. Put the code in `/opt/breakandbarrel` with a `.env` file: `BB_DOMAIN`, `BB_SYNC_KEY` (long), `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`.
4. `docker compose up -d --build`. Update later with `git pull` and the same command.
5. Add the cron line in `scripts/backup.sh` (daily copies, 30 days).
6. `bash android/build.sh https://your.address` on a computer with the Android SDK, commit the new files in `public/downloads`, and update the server.

Data is in the `bb-data` volume (`db.json`, `otp.json`). To move data from the Vercel site, download a backup there and restore it (section 6).

The Turnstile check applies to connecting a new device and is hidden unless Cloudflare needs a tap. Without the two keys it is off.

Vercel still works as an alternative (Upstash Redis through Vercel Storage plus `BB_SYNC_KEY`), but its free plan is for non-commercial use.

## 5. Running without internet

- Hosted on Vercel: a device that is already open keeps working and queues its changes. Devices do **not** see each other until the internet returns.
- Self-hosted on a computer inside the shop: devices on the shop Wi-Fi keep syncing without internet. Use `npm ci`, `npm run build`, `npm start` with `BB_SYNC_KEY` set, or `docker compose up -d --build`. Data is saved in `data/db.json`. The server mode has been tested on a development computer, not yet inside Docker, on a droplet or behind Cloudflare; plan a trial day before relying on it.

## 6. Backups

- Settings > Backup > **Download backup** saves every record to one file. Do it weekly and keep it private: it contains staff sign-in details.
- There is no restore button. A developer restores a backup either by saving it as `data/db.json` on a self-hosted server (server stopped), or on the hosted site by sending it to `/api/sync/push` with the header `x-bb-key` and the body `{"cid":"restore","ops":[{"c":"reset","v":<backup file>}]}`. A restore replaces all current data.

## 7. Before opening day

1. Set staff passwords (until then the PIN works as the password).
2. Check rate plans and menu prices.
3. Stock screen: add each ingredient and drink with its unit, cost and the quantity counted today.
4. Settings > Menu: give each item a recipe, or a cost, so stock and profit are correct.
5. Clear test sales (Settings).
6. Open a shift before taking the first payment.
7. Settings > Payments: switch on only what the shop takes, add each QR and account name until the checklist says Ready, and send a small test payment to each. The app records payments; it does not collect or confirm money.

## 8. Daily and weekly routine

- Daily: open a shift, record spillage, wastage, expired items and staff meals on the Stock screen, close the shift with the cash count and the GCash and card statement totals.
- Weekly: count the shelf, review Stock > Variance and Sales > Profit, download a backup.

## Account security

- Each person turns on two-step sign-in under Help. A new device then needs the password and a code from an authenticator app. The owner can turn it off for a lost phone in Settings > Staff. The codes are checked by the server; their secrets are stored apart from the shop data (`bb:otp` in Upstash, `data/otp.json` when self-hosted).
- The server refuses account, rate and settings changes from ordinary staff devices (`src/server/permissions.ts`).
- Limits: a device already connected with the sync key has full access, and sign-in on it does not ask for a code. Every connected device holds a copy of staff PINs and password hashes (needed to sign in offline), so only connect devices you trust, and use long passwords.

## 9. Known limits

- Reports are only as accurate as the recipes, costs, counts and entries put in.
- All data is kept in each browser, which has limited space (a few MB). After many months of busy trading it can fill up. Archiving old records, or moving to a full database, is the first improvement a developer should plan.
- The free Upstash and Vercel plans have usage limits; check them monthly. Vercel's free plan is meant for non-commercial use, so check its terms and budget for a paid plan.
- If two devices edit the same record at the same moment, the last one wins. Two checkouts in the same second can repeat a bill number.
- The activity log keeps the latest 2,000 entries.
- Not tested with a physical receipt printer, cash drawer or light relay.
- The receipts and reports are not a BIR-registered point of sale. Ask an accountant what is required for official receipts.
