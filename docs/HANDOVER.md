# Break & Barrel: handover and technical guide

For the owner, and for any developer the owner hires. Setup details of each feature are in [README.md](../README.md).

## 1. What you own and must receive

| Item | Where it is now | How to hand it over |
|---|---|---|
| Source code | GitHub repository `yuidez41-lgtm/breakandbarrel-app` | GitHub > Settings > Transfer ownership to the owner's account |
| Website hosting | Vercel project `breakandbarrel-app` | Transfer the project to the owner's Vercel account, or the owner imports the repository as a new project (section 4) |
| Database | Upstash Redis `breakandbarrel-db`, added through Vercel Storage | Moves with the project if Vercel allows it. Otherwise make a new one and restore a backup (section 6) |
| Sync key (`BB_SYNC_KEY`) | Vercel environment variable | The owner sets a **new** one after the handover, so the previous developer no longer has access |
| Android signing key | `android/release.keystore` and `android/keystore.properties`, on the developer's computer only (not in GitHub) | Give both files privately (USB). Without them the table app cannot be updated, only reinstalled |
| Domain | `breakandbarrel-app.vercel.app` (free Vercel address) | A custom domain is optional; buy it in the owner's name |

After the transfer, the owner changes every staff password in Settings > Staff and removes accounts that should not exist.

## 2. What it is built with

- Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4, lucide-react icons, qrcode.
- Table tablet app: a small Android (Java) wrapper in `android/`.
- Barrel Agent: a Windows helper in Rust (`agent/`) for the receipt printer, cash drawer and table lights.

Any web developer who knows React and TypeScript can maintain it.

## 3. How it works

Every device keeps its own full copy of the data in the browser and works from that copy. Changes are sent to the server as small per-record operations, and other devices pick them up every few seconds.

| Folder or file | Content |
|---|---|
| `src/app` | Screens (`/`, `/kitchen`, `/kiosk`, `/tv`) and the sync API (`/api/sync/*`) |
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

## 4. Deploying on Vercel

1. Import the GitHub repository into Vercel.
2. Storage > add Upstash Redis (free plan) and connect it. It adds the `..._REST_API_URL` and `..._REST_API_TOKEN` variables.
3. Add `BB_SYNC_KEY` (a long password), for Production only.
4. Deploy. Only the production deployment of the `main` branch opens the database.
5. Open the site on the main device, enter the key once, then set staff passwords of 8 characters or more.

Every push to `main` goes live. Refresh all devices after an update.

## 5. Running without internet

- Hosted on Vercel: a device that is already open keeps working and queues its changes. Devices do **not** see each other until the internet returns.
- Self-hosted on a computer inside the shop: devices on the shop Wi-Fi keep syncing without internet. Use `npm ci`, `npm run build`, `npm start` with `BB_SYNC_KEY` set, or `docker compose up -d --build`. Data is saved in `data/db.json`. This option has not been tested on a real shop computer or server; plan a trial day before relying on it.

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

## 8. Daily and weekly routine

- Daily: open a shift, record spillage, wastage, expired items and staff meals on the Stock screen, close the shift with the cash count and the GCash and card statement totals.
- Weekly: count the shelf, review Stock > Variance and Sales > Profit, download a backup.

## 9. Known limits

- Reports are only as accurate as the recipes, costs, counts and entries put in.
- All data is kept in each browser, which has limited space (a few MB). After many months of busy trading it can fill up. Archiving old records, or moving to a full database, is the first improvement a developer should plan.
- The free Upstash and Vercel plans have usage limits; check them monthly. Vercel's free plan is meant for non-commercial use, so check its terms and budget for a paid plan.
- If two devices edit the same record at the same moment, the last one wins. Two checkouts in the same second can repeat a bill number.
- The activity log keeps the latest 2,000 entries.
- Not tested with a physical receipt printer, cash drawer or light relay.
- The receipts and reports are not a BIR-registered point of sale. Ask an accountant what is required for official receipts.
