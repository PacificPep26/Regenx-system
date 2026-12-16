# HANDOFF: RegenX Partner Hub

Written for an AI agent or developer picking this project up. The user writes in Vietnamese; reply in Vietnamese unless asked otherwise. For setup see [README.md](README.md). Do not commit `.env` (it holds secrets; `.env.example` is the template).

## 1. What this is

RegenXLabs runs a drop-ship distribution program with Global Pharmaceutical (GP). Partner **stores** (websites) prepay a deposit and receive wholesale pricing. Customers order on the partner's own site; the partner then enters the order here. Wholesale cost is deducted from prepaid credit, GP packs and ships to the customer, and shipping is billed separately. Every Monday the system issues a statement: the partner replenishes credit back to its deposit, and any overage is billed separately.

This app is the central control plane: stores, customers, orders, ledger, statements, GP fulfillment, chat, notifications.

Program rules (from the original brief):
- **Starter**: $10,000 deposit, 5% off standard wholesale. **Premium**: $50,000 deposit, 10% off.
- Credit must be kept at the deposit level; weekly replenishment = deposit − remaining credit.
- Orders above available credit may be fulfilled **subject to approval**; the excess is an *outstanding* balance, due the following week and paid separately from replenishment.
- Shipping is paid by the partner and never reduces credit.
- Shipping destinations must be legally authorized. Everything is subject to regulatory approval.

Source catalog: `RegenX_10_Vial_Box_Pricing_Updated.pdf` (8 pages, 254 vial SKUs, USD per box of 10). `prisma/seed/products.csv` stores per-vial unit prices (box price ÷ 10) for system calculations and preserves the existing SKU. **These price files are confidential: gitignored, never commit them** (the repo is public); `seed.ts` falls back to `products.example.csv` when the real file is absent. The standard catalog is reconciled to the current PDF; removed SKUs are made inactive without deleting history.

## 2. Roles

| Role | Can | Cannot |
|---|---|---|
| `ADMIN` | Everything: stores, users, catalog, payments, adjustments, approve overage holds, statements, CSV export | n/a |
| `FULFILLMENT` (GP) | GP dashboard, fulfillment queue, read-only view of every store's orders and customers, chat and inbox, cross-store customers list. **Sees no wholesale prices or totals** (`canSeePrices` is false); sees only its own packing fee, $10 per unit shipped (`lib/gpFee.ts`) | A store's account money (deposit balance, ledger, statements, reports), creating or editing orders and customers, settings |
| `PARTNER_OWNER` | Own store only: customers, orders, CSV import, chat, ledger, statements | Anything outside their store |
| `PARTNER_STAFF` | Same as owner, but cannot cancel submitted orders and can be blocked from seeing $ (`Store.hideAmountsFromStaff`) | |

All store scoping goes through **`lib/auth.ts`**:
- `requireStore(slug)` for pages. Returns `{ user, store, canSeeMoney, canEdit, isAdmin }`. GP gets `canEdit=false`, `canSeeMoney=false`.
- `requireStoreById(storeId, { ops?: true })` for server actions. GP is rejected unless `ops: true` (used only by chat and saved views).
- Never trust a `storeId` from the client without going through these.

Demo accounts (all password `ChangeMe123!`): `admin@regenx.local`, `gp@regenx.local`, `alpha@partner.local` (Starter), `beta@partner.local` (Premium).

## 3. Stack

Next.js 15.5 (App Router, server actions, Turbopack), React 19, TypeScript, Tailwind v4, Prisma 6 + PostgreSQL 16 (docker compose, **host port 5434**), zod, bcryptjs, jose (JWT session cookie `rx_session`), papaparse (CSV import), lucide-react (icons), vitest. Package manager: pnpm (build scripts approved in `pnpm-workspace.yaml`).

Dev server used so far: `pnpm dev -p 3100` (port 3000 was occupied on the user's machine).

## 4. Money model (most important, do not break)

All money is **integer cents**. `LedgerEntry` is append-only; balances are `SUM(amountCents)` per bucket, never stored.

Buckets: `CREDIT` (prepaid, positive = available), `OUTSTANDING` (overage owed), `SHIPPING` (owed).

- Pure rules live in `lib/ledger.ts` (`priceOrder`, `splitCharge`, `refundEntries`, `allocatePayment`, `statementFigures`, `statementPeriod`). Transactional flows live in `lib/orders.ts` and `lib/statements.ts`.
- Every money mutation locks the store row (`SELECT ... FOR UPDATE`) inside a transaction, so concurrent submits cannot overspend.
- `submitOrder`: re-prices from the current catalog, applies the tier discount, checks destination (`Store.allowedRegions`), restricted SKUs (`Product.restricted` vs `Store.allowRestricted`) and overdue statements. Fully covered by credit becomes `APPROVED`; otherwise credit is drained, the rest goes to `OUTSTANDING`, and the order becomes `ON_HOLD` until an admin runs `approveHold`.
- `markShipped`: GP enters carrier, tracking and shipping fee. The fee goes to `SHIPPING` only.
- `recordPayment` allocation order: OUTSTANDING, then SHIPPING, then CREDIT. Then `settleStatements`.
- Weekly cron `GET /api/cron/weekly-statements` (Bearer `CRON_SECRET`, `vercel.json`: Mondays 11:00 UTC) closes the previous Mon-Sun week in `America/New_York`, creates one statement per store (idempotent via unique `storeId+periodStart`), and flips unpaid past-due statements to `OVERDUE`, which blocks new orders.

Order lifecycle: `DRAFT -> (ON_HOLD) -> APPROVED -> PACKING -> SHIPPED -> DELIVERED`, plus `CANCELLED` (reverses exactly what the order charged).

## 5. Feature map (where things are)

```
app/
  login, forgot-password, reset-password     auth pages (public)
  (app)/                                     authenticated shell (layout loads nav, unread counts)
    overview            admin dashboard
    gp                  GP dashboard: queue, SLA aging, pick list, per-store inventory
    fulfillment[/id]    queue (table/board), pack/ship/deliver
    inbox, notifications
    customers           cross-store customer stats + filters (+ /api/customers/export CSV, admin only)
    stores, users, statements, catalog, search, account
    s/[slug]/           per-store: orders (+new, import, [id], [id]/edit), customers (+new, [id]),
                        chat, ledger, statements (+[id] printable), settings (admin: payments, adjustments, users)
  actions/              server actions: auth, reset, orders, customers, ops, chat, notifications, views, import
  api/cron/..., api/customers/export
components/             Nav, NotificationBell (in-page panel), FilterBar (search/filters/saved views),
                        OrderForm + ProductBrowser (Shopee-style product grid), Dialog (useDialog),
                        OrderViews (table + board), Chat, etc.
lib/                    auth, session, db, ledger, orders, statements, balances, notify, newOrders,
                        query (URL param parsing helpers), orderQuery, customerQuery, schemas, money, views
prisma/                 schema.prisma, migrations, seed.ts (catalog + demo), seed/products.csv,
                        seed/duplicates-report.csv, demo-orders.ts
tests/                  ledger.test.ts (unit), flow.test.ts + reset.test.ts (DB integration)
```

Other behaviors worth knowing:
- **Notifications** (`Notification`, audience STORE/ADMIN/FULFILLMENT) plus per-user "seen" timestamps. Sidebar shows a red badge with the count of new orders next to each store (`lib/newOrders.ts`, cleared by opening that store's Orders via `StoreSeen`).
- **Chat**: one channel per store, `Message`, optional `orderId` tag. Client polls every 4s (not realtime). Participants: store users, admin, GP.
- **Saved views**: `SavedView.config.query` stores the URL query string per user and page.
- **Password reset**: user requests -> `PasswordReset` (SHA-256 of token only, 1h, single use) + admin notification; admin can also reset from `/users` (temp password shown once, sessions revoked via `User.sessionVersion`). Email via Resend only if `RESEND_API_KEY` is set.
- **Create store** (`/stores`) also creates the owner login and shows the credentials once.
- Catalog edits (name, strength, source code, price, flags) and "New product" are admin-only and audited. SKU is generated (`NAME-STRENGTH`, `-B` suffix on collision) and immutable.

### Added later (read before touching these areas)
- **Store dashboard** `/s/[slug]/dashboard` is the partner landing page: deposit bar and replenish due, orders by status, 7/30-day sales, per-product ordered/pending/shipped/delivered (activity from orders; physical stock is the separate Stock control below). Layout is priority-ordered: alerts, deposit + pipeline, recent orders, then a collapsed "Sales & product stats".
- **Stock control (GP warehouse)** `lib/stock.ts`, pages `/stock` and `/stock/history`, actions `app/actions/stock.ts`. Append-only `StockMovement` (RECEIPT, ADJUST, RESERVE, RELEASE, SHIP) with `onHandDelta` / `reservedDelta`; on hand = sum of the first, reserved = sum of the second, available = on hand - reserved. Hooked into `lib/orders.ts`: an order that becomes APPROVED reserves its units (`submitOrder`, `approveHold`), cancel releases them, shipping calls `shipFromStock` which **refuses to ship** (rolls back, clear error) if a *tracked* product (`Product.trackStock`) lacks physical stock, then consumes on hand + the reservation. Untracked products are never checked; receiving stock turns tracking on. Orders are never blocked at submit (overselling shows as "short" to GP). Low/out alerts (`Product.reorderLevel`) notify GP and admin and appear on the GP dashboard. Partners only see an "out/low stock" tag in the product picker, never quantities. `prisma/backfill-stock.ts` reserves stock for orders approved before this existed (idempotent). Only GP and admin can change stock.
- **Reports** `/reports` (admin, all stores, filter by store) and `/s/[slug]/reports` tab (a store, money-visible users only): sales by **day or month** (New York time) with orders, units, wholesale, shipping, top products, date range, CSV export (`/api/reports`). Logic in `lib/reports.ts`, covered by `tests/reports.test.ts` (timezone boundaries, cancelled/drafts excluded).
- **Navigation (kept deliberately small)**: admin sidebar = Home, Orders to ship, Messages, Reports + collapsible "More" (Stores, Customers, Stock, Statements, Catalog, Users, Warehouse view, Search); GP = Home, Orders to ship, Messages + More. Inside a store, top tabs are Dashboard, Orders, Customers, Chat, Account; Account has a second row (Balance, Statements, Reports, Plan & API, Settings). Do not add new top-level items; put them under More or Account.
- **GP earnings and payouts**: GP earns `GP_FEE_PER_UNIT_CENTS` ($10, `lib/gpFee.ts`) per unit on SHIPPED/DELIVERED orders. `/earnings` (GP; admin can view) shows totals, a per-day and per-week table (New York days) and a Request payout button; `/payouts` (admin, under More) approves (Mark paid with method/reference) or rejects (reason). Table `GpPayout`, logic in `lib/gpEarnings.ts` (advisory lock, one open request, amount <= available). Separate from the store ledger. Known shortcut: history uses today's rate.
- **Chat removed from the UI** (no Messages menu, no store Chat tab, no order chat links). `/inbox` and `/s/<slug>/chat` redirect. The `Message`/`ChatRead` tables, `app/actions/chat.ts` and the unread-chat counts in `lib/notify.ts` still exist (dead code, kept so old data is not lost); delete them in a cleanup if chat is never coming back.
- **Inventory model (per store, `Store.inventoryMode`, default on for new stores, off for existing until admin turns it on in the store's Settings)**: the store *adds inventory* (`InventoryOrder`, `lib/inventory.ts`, form opens in place from the dashboard or the Inventory page). The cost of goods is **charged at wholesale when it is added** (credit first; the part above credit becomes outstanding and the order waits ON_HOLD for admin approval, with a top-up button for the owner). Once charged (or approved) the units join the store's own stock at once (`StoreStock`/`StoreStockMovement`, trigger-maintained, `lib/storeStock.ts`; no GP step). A **customer order** (the old "order") picks products only from that stock, is **not charged for the goods again** (`creditAppliedCents` 0), reserves the units when APPROVED, and ships from the store's stock; shipping is billed separately as before. Cancelling a customer order releases the units; a held inventory order can be cancelled (charge reversed), one already in stock is fixed with admin Adjust. Inventory needs a received deposit (store ACTIVE). Mode off = the legacy flow (each order charges its goods). Top-up: owners ask (`TopUpRequest`, `lib/topups.ts`, admin page `/topups`), the admin records the payment with the normal `recordPayment`. Extras: stock history (`/s/<slug>/inventory/history`), CSV export, per-product minimum with low-stock alert, admin stock adjust (quantity only, never money), dashboard shows inventory units/value and goods + shipping for the current Mon-Mon week.
- **Goods cost vs shipping cost**: always shown as two separate things. Goods = wholesale total (taken from credit, overage becomes outstanding). Shipping cost = what GP enters when shipping (`Order.shippingFeeCents`, SHIPPING bucket, "Shipping due"), billed separately and never taken from credit. UI labels: Goods cost / Shipping cost (order detail has two blocks, lists have Goods and Shipping columns, ledger buckets read Goods (credit) / Over credit / Shipping). API v1 adds `goodsCostCents` and `shippingCostCents` next to the old fields.
- **Scale design** (verified with 10,000 orders / 200 stores / 5,000 products, then the test data was deleted): `Store.creditCents/outstandingCents/shippingCents` and `Product.onHand/reserved` are **trigger-maintained caches** of the ledger / stock journals (migration `scale_counters_indexes`; never write them directly; `tests/stock.test.ts` asserts they equal the journals). All big lists are paginated/filtered in SQL; dashboards show bounded top-N with links and CSV exports; order form searches products/customers through `/api/store/[slug]/products|customers` (one page at a time, so catalog size never reaches the browser); sidebar shows at most 8 stores for admin/GP. Trigram (pg_trgm) indexes serve ILIKE search. Notifications older than 90 days are pruned by the weekly cron. `/api/unread` has a 4s per-instance cache.
- **Running at scale**: one Node process saturates one core (~30 req/s of this app's pages on the dev machine under non-stop load; 4 instances behind a load balancer roughly doubled that on the same box, which also hosted the DB and the load generator). Run several instances (JWT sessions are stateless) and give each `?connection_limit=N` in `DATABASE_URL` so instances x N stays below Postgres `max_connections` (or use PgBouncer). The in-memory throttles/caches are per instance.
- **Live notifications** (superseded by section 11, Realtime): `GET /api/unread` was polled every 8s by `components/Nav.tsx` (bell count, Inbox and per-store Chat badges, new-order badge, toast). `lib/notify.ts` `unreadCounts` is the source. Chat itself polls every 4s.
- **Addresses**: country is a select (`lib/countries.ts`); US requires a 2-letter state, other countries take free text. Shipping is allowed only for `Store.allowedRegions` (e.g. `US, VN, US-TX`), checked at submit. Phone is required everywhere.
- **Product picking** is a modal (`components/ProductPicker.tsx`), most-ordered products first (`popularProducts` in `lib/pickers.ts`).
- **Password reset**: `/forgot-password`, `/reset-password`, admin `/users`.
- **Dev tools** (`scripts/`, need the dev server on :3100, run with `node --env-file=.env`): `mobile-audit.mjs` (overflow + console errors at 390px), `e2e-stock.mjs` (GP receives/ships, cleans up its own rows), `hydration-diff.mjs`, `e2e-order.mjs`, `e2e-chat-notify.mjs`, `hover-check.mjs`, `console-errors.mjs`, `shot.mjs`, `html-to-pdf.mjs`. They drive headless Chrome (playwright-core) with signed session cookies. Git Bash rewrites `/s/...` paths, so prefix `MSYS_NO_PATHCONV=1`.
- **Never write binary files through shell redirection / PowerShell text cmdlets**: `RegenX_Order_Flow_User_Guide.pdf` was once saved that way and every stream was corrupted (UTF-8 replacement chars). Use `scripts/html-to-pdf.mjs` (Chrome writes the bytes) or a binary-safe writer. The HTML sources that were in `.audit/` were deleted during cleanup; only the (fixed) PDF remains, so edit it by recreating the HTML and running `scripts/html-to-pdf.mjs`.
- After a Prisma schema change stop the dev server before `prisma generate` (Windows locks the engine DLL), then clear `.next` and restart. Running `pnpm build` in the same folder as a running dev server corrupts the dev cache (stale pages/hydration errors): restart dev after building.
- Docker Desktop must be running for Postgres (`docker compose up -d`).

### Program features added after the first pass
- **Overdue rule**: `submitOrder` only refuses when the order needs credit beyond the balance *and* the store has an OVERDUE statement (program text: RegenX may limit *additional* fulfillment).
- **Premium order API** `lib/apiKeys.ts`, `app/api/v1/orders[/id]`: Bearer `rxk_…` keys (SHA-256 stored, shown once, max 5 active per store, 60 req/min/key), idempotent on `externalRef` (409), 201 submitted / 202 saved as draft / 422 invalid. Shared creation core: `lib/orderCreate.ts` (used by the web form and the API). `middleware.ts` must keep `api/v1` and `api/cron` out of the cookie-login redirect.
- **Plan tab** `/s/[slug]/plan`: tier perks, labeling notes, insurance status (Premium can request; admin sets status in store Settings), API keys.
- **Product UPC + documentation links** (admin Catalog), **store labelNotes** shown on the GP packing slip, UPC in pick-list CSV, Premium **Priority** badge and ordering in GP queue and Inbox.
- Open items: statement emails need `RESEND_API_KEY` + `STATEMENT_FROM_EMAIL` on the web service; confirm whether the price list is the *standard* price the 5%/10% applies to.

## 6. UI rules (user's explicit preferences)

White-dominant, **red (`#c8102e`) and navy (`#1b2a41`) accents**, flat with **no border radius** (global `* { border-radius: 0 !important }`), minimal helper text, **mobile-first**, Notion-like organization (sidebar per store, table/board, full filters and search on every list). Use in-app modals (`components/Dialog.tsx` `useDialog`), **never** `window.confirm/prompt/alert`. Icons: lucide-react only. Shared classes (`btn`, `btn-primary`, `btn-danger`, `input`, `label`, `panel`, `th`, `td`) are Tailwind v4 `@utility` blocks in `app/globals.css`.

## 7. Gotchas

- **After any `schema.prisma` change**: `pnpm prisma migrate dev`, `pnpm prisma generate`, then **restart the dev server**, otherwise pages 500 with "Cannot read properties of undefined".
- Tailwind v4: component classes must be `@utility`, not `@layer components` + `@apply` of other custom classes; `--radius-*: 0` is invalid.
- `"server-only"` is aliased to a stub in `vitest.config.ts` so lib code can be tested.
- React effects must not return a value (`useEffect(() => { fn(); }, ...)`, not `useEffect(() => fn(), ...)`). This broke the chat page once.
- On the user's Windows machine, very long bash heredocs with quotes fail; write large patch scripts to a file and run them, or use the Write/Edit tools.
- Date filters in `lib/query.ts` assume a fixed UTC-5 offset (marked `shortcut:`), so they are off by one hour during daylight saving.
- In-memory throttles (login attempts, reset requests) are per server instance. Move to DB/Redis if you run more than one instance.

## 8. Testing

`pnpm test` runs the unit tests. DB integration needs `TEST_DATABASE_URL` pointing at a **separate** database (the tests TRUNCATE tables): `postgresql://regenx:regenx@localhost:5434/regenx_test`, migrated with `prisma migrate deploy`. Current state: 25 tests, all passing (money rules, concurrent submits, overage and cancel/refund, shipping bucket, statement idempotency and settlement, overdue block, password reset). `pnpm tsc --noEmit`, `pnpm lint` and `pnpm build` were clean at last check.

Pages were smoke-tested over HTTP per role (including partner isolation 404s) with signed session cookies. **Client-side interactions were not driven in a real browser by the agent**; the user reported UI problems from screenshots (all fixed so far: chat effect error, bell opening a page instead of a panel, native dialogs, clipped "New order" button).

## 9. Known gaps and ideas

- Catalog data from the PDF is messy (shared/missing codes, same product at different prices); see `prisma/seed/duplicates-report.csv`. Admin must review before going live. Restricted flags were set by name pattern and need human review (not legal advice).
- Stock has no per-warehouse / lot / expiry tracking, no purchase orders, and the stock list is computed in memory (fine for hundreds of SKUs).
- No product images or categories (the PDF has none). The product grid groups by name only.
- The 4 balance cards in the store layout duplicate the dashboard's deposit panel on the dashboard tab (harmless; could be hidden there).
- No automatic order ingestion (REST API or Shopify/WooCommerce plugin). Orders are entered manually or via CSV.
- Chat is polling, not realtime. Statement PDF is browser print. Email only through Resend if configured.
- No UI to edit Store `requiredBalance`/discount independently of tier; no per-store price overrides.
- (Outdated) It is deployed: see section 10 and section 11.

## 10. Deployment (Railway)

- Project **regenxsystem** (Railway workspace "pacificpep26's Projects"), environment `production`, services **web** (the app) and **Postgres**. Public URL: https://regenxsystem.up.railway.app (the Railway-provided domain; rename it with the GraphQL `serviceDomainUpdate` mutation, the CLI cannot).
- **Update: the repo IS connected now; every push to `main` auto-deploys the `web` service** (migrations run on start). Older note: deploys used to be made with `railway up --service web --ci`. To get deploy-on-push, install/authorise the Railway GitHub app for that repo in the dashboard and connect the web service to it.
- Variables on web: `DATABASE_URL` (reference to Postgres, with `?connection_limit=10`), `SESSION_SECRET`, `CRON_SECRET`, `APP_URL`, `NODE_ENV`. `RESEND_API_KEY` / `STATEMENT_FROM_EMAIL` are optional (statement and reset emails). Build config: `railway.json` + `packageManager` (pnpm 12) + `engines.node >= 22` (Railpack's default pnpm 9 cannot read this repo).
- Start command is set on the service (`pnpm prisma migrate deploy && pnpm start`); `railway.json`'s startCommand was not honoured, so migrations run through the service setting.
- Postgres has no public TCP proxy: run one-off tasks inside the container, e.g. `railway ssh --service web -- sh -c 'cd /app && pnpm prisma migrate status'`. Quoting through ssh is fragile: for scripts pipe base64 into node. Create the first admin with `ADMIN_EMAIL=... ADMIN_PASSWORD=... pnpm db:admin` the same way; seed the catalog with `SEED_DEMO=0 pnpm prisma db seed`.
- **Weekly statements**: Railway service `statements-cron` (image alpine, cron `0 11 * * 1`, `wget` with `CRON_SECRET`/`APP_URL` referenced from web). `vercel.json` is unused on Railway.

## 11. Ashton pen warehouse, two-parcel orders, realtime (Dec 2026). READ THIS FIRST for anything touching stock, fulfillment, Sell or notifications

Everything below is implemented, pushed to `main` and live on Railway unless marked "not verified". The user is Vietnamese (reply in Vietnamese, short, conclusion first, no long dashes, say "chua kiem" instead of guessing, never claim "done" without verifying; they dislike being told something is untested when it could have been tested). **This repo is public: never write passwords, tokens, phone numbers or customer data into docs or code.** Logins and contact details live outside the repo (ask the user).

### 11.0 Warehouse kinds (GP mirrors Ashton)
Both warehouses are one mechanism: a hidden `Store` with `isWarehouse=true` and `warehouseKind` "pen" (Ashton) or "vial" (GP, slug `gp`, created on first use by `warehouseStore(tx, kind)`). `incomingForWarehouse(kind)`, `receiveAtWarehouse(..., kind)` and `shipFromWarehouse(tx, orderId, actor, kind)` take the kind; `WarehouseReceipt` is unique per (order, kind) because one purchase is counted separately by each warehouse. GP flow: Incoming goods (`/receiving`) then Mark received, vials appear in GP Stock, shipping the vial part deducts GP warehouse stock and is blocked if not received. Sell, replace tags and Ashton earnings start date stay pen-only.

### 11.1 Business model (as the user explained it)
- **Pure Peptide** is the main partner store. The admin buys goods for partner stores (inventory orders). **Pens and kits** are shipped to **Ashton**, a physical warehouse; **vials** go to **GP**.
- **Ashton** (a `FULFILLMENT` user with `User.itemKind="pen"`) counts incoming goods and presses Mark received (`/receiving`, "Incoming goods"), then holds the stock. **GP** (`FULFILLMENT`, `itemKind="vial"`) handles vials only.
- **Customer orders**: when a store submits an order with both pens and vials it ships in **two parcels** (`OrderPart`). Ashton packs/ships the pen part, GP the vial part, each with its own carrier and tracking number; the order becomes SHIPPED when all parts shipped. Each shipped kit earns Ashton $10, each vial earns GP $10 (`lib/gpFee.ts`).
- **Sell**: Ashton can take units from a store's goods for itself. It picks products (a cart that spans several stores), pays the **wholesale total of that store (basePrice x (10000 - store.discountBps)/10000) plus a $10 Wise fee** via Wise (QR), presses "I have paid". Ashton's stock goes down at once, a `WarehouseSale` is created (`PAID_REPORTED`) and the admin is notified. The admin presses **Money received** (`CONFIRMED`) or Cancel (units return). After Money received, the admin sends replacement goods; Ashton counts them under Incoming goods, then taps the red "N to replace" tag on that product/store (or "Goods replaced" on the sale). **Confirming does NOT add stock** (stock only rises through receiving). The sale keeps a per-line store (`WarehouseSaleItem.storeId`) and per-line `restockedAt`. The "contact after paying" person is configured in `components/SellModal.tsx`.
- **Pure Peptide / other stores must never see** anything Ashton takes or does in the warehouse (no store topics are emitted for warehouse events, no deduction in the store's own stock).
- Ashton's UI must **not mention "GP"**, shows only pens/kits everywhere, enforced server side.
- Crypto top-up is hidden (`CRYPTO_ENABLED=false` in `lib/constants.ts`), Wise only.

### 11.2 Data model
- `Store.isWarehouse` (the hidden Ashton store, slug `ashton`, `inventoryMode` true, status PENDING). It reuses `StoreStock`/`StoreStockMovement` (journal + triggers; INSERT/DELETE only). It is excluded from partner lists, statements cron, overview, stores page, sidebar store lists.
- `User.itemKind` ("pen" | "vial" | null); `lib/scope.ts` `scopeKind(user)`, `scopeProduct(user)`. `requireRole` blocks pen users (notFound); `requireOps` lets them through (fulfillment pages, inventory, receiving, earnings, actions). `requireStore/requireStoreById` block pen users.
- `OrderPart` (orderId, kind, status, carrier, trackingNo, shippingFeeCents, packedAt, shippedAt, unique(orderId,kind)). `lib/parts.ts` `ensureParts` creates parts at approval only for mixed orders. `startPacking/markShipped` take `kind`; per-kind stock lines (`shipStoreStock(..., only)`, `shipFromStock(..., only)`); cancel is blocked once a part shipped.
- `WarehouseReceipt` (one per inventory order), `WarehouseSale` (+ `restockedAt`), `WarehouseSaleItem` (productId, storeId, qty, unitPriceCents, `restockedAt`).
- `Notification.userId` / `Notification.kind`: a notification can target one person or one packer kind (`notificationWhere` in `lib/notify.ts`). Payout results go only to the requester; "Incoming goods" only to pen users, vial inventory only to vial users.
- Migrations (in order): store_stock_source, warehouse_receipts_sales, warehouse_sale_store, order_parts, notification_target, sale_item_store, sale_restocked, sale_item_restocked.
- `lib/warehouse.ts`: `warehouseStore`, `wholesalePrices`, `incomingForWarehouse`, `receiveAtWarehouse`, `createWarehouseSale(items:{productId,qty,storeId?}[], actor, fromStoreId?)`, `confirmWarehouseSale`, `markSaleRestocked`, `markLineRestocked`, `cancelWarehouseSale`, `shipFromWarehouse` (Ashton shipping a customer order deducts its stock; not enough stock blocks the shipment).
- `lib/inventory.ts`: Undo purchase within 24h (`UNDO_WINDOW_MS`); `notifyIncoming` tells Ashton about pen lines (link `/receiving`) and GP about vial lines.
- Earnings (`lib/gpEarnings.ts`): `earningsByDay/payoutSummary(kind, userId)`; items count when their own parcel shipped; pen units belong to Ashton only from the warehouse store's `createdAt`, earlier pen units stay GP's, so admin totals are unchanged. Payout requests are per person (one open request each).

### 11.3 Pages and components
- Ashton: `/inventory` (Stock grouped per partner store, only goods the warehouse has really received; red "N to replace" tags are one-tap buttons `ReplaceBadge`; "Your sales" list with status per sale; `SellModal`), `/receiving`, `/fulfillment` (pen parts), `/earnings`. Sidebar: Stock, Incoming goods (red count), Orders, Earnings, then Stores list with a red count of goods to replace per store (`NavStore.owed`).
- GP (vial): `/inventory` forced to vials and without the warehouse row; pick list scoped to vials; fulfillment scoped.
- Admin: `/warehouse/ashton` and `/warehouse/gp` (counts, stock >0 only, Ashton sales with `SaleActions` Money received / Cancel and replaced status), `/payouts` shows who requested.
- Guided tour: `components/HowItWorks.tsx`, the "?" button next to the bell, steps per role (`PEN`, `VIAL`, `ADMIN`, partner), targets via `data-tour` attributes, rendered in a portal.

### 11.4 Realtime (SSE, not WebSocket)
- `lib/live.ts` in-memory bus; `audit()` (`lib/audit.ts`) and `notify()` emit topic ticks (300ms commit delay); `topicsFor` maps audit entities to topics (`store:<id>`, `admin`, `ops`, `kind:pen`, `kind:vial`, `user:<id>`, `catalog`); `topicsForUser` fixes what each user listens to; `GET /api/live` (SSE, ping 25s) in `app/api/live/route.ts`; `components/Nav.tsx` listens, then refetches `/api/unread` and `router.refresh()` (max once per second, never while typing or a dialog is open; a held refresh runs within 3s; 60s safety poll).
- Ticks carry no data. Warehouse events (sale, confirm, replaced, receive) tick only admin and Ashton. Single Railway instance assumed: with more instances replace the bus with Postgres LISTEN/NOTIFY or Redis. A real two-browser test (admin + Ashton) passed locally; "not verified": connection lifetime behind Railway's proxy.
- Pages with an open SSE never reach Playwright `networkidle`; use `waitUntil: "load"`.

### 11.5 Working rules agreed with the user
- **Push rule**: after finishing, run `npx tsc --noEmit` and the full vitest, then commit and `git push` yourself without asking. Docker Desktop must be running for the tests (`docker compose up -d db`, test DB port 5434, `TEST_DATABASE_URL=postgresql://regenx:regenx@localhost:5434/regenx_test`, migrate it with `DATABASE_URL=... npx prisma migrate deploy`). Never push if the test run failed because the DB was down: check first. Never commit `public/`, secrets, price PDFs, or scratch files (`_demo.cjs`, `scripts/_tour.mjs`, `scripts/_sell.mjs`, `scripts/_e2e.mjs`).
- **Production data changes** (Railway): take a backup (print records or save JSON outside the repo), dry run when destructive, then run. Pattern: write a Node CJS script, `B64=$(base64 -w0 file); railway ssh --service web -- sh -c "cd /app && echo $B64 | base64 -d | node" < /dev/null`.
- Never use `rm` or broad `taskkill`; stop only processes you started (dev server `pnpm dev -p 3100`).
- UI: white, red + navy, flat, no radius, mobile-first (check 360px), lucide icons, in-app dialogs only, minimal clicks (show things directly instead of hiding them behind expanders), one place per fact.
- Product names: parenthetical notes were stripped from TB500 and Wolverine; duplicate "-B" SKUs (TB500, Cardiogen, HCG, LL37, Melanotan I, Snap-8) were deactivated, keeping the non-"-B" row. Prices of those were only partly verified against the PDF (the PDF text is column-shifted); Cardiogen 20mg may need the other row.

### 11.6 Production state (as of 2026-12-16)
- Stores: Pure Peptide, Ashton (warehouse), Demo Store (test store `demo-store`; the user will ask to delete it later: back up, then delete the store and its test owner with a FK-recursive delete script, dry run first).
- Ashton warehouse was reset to empty (no stock, receipts, sales). Pure Peptide's inventory order #3 (25 + 25 Retatrutide Pen) waits in Ashton's Incoming goods; Demo Store's order also appears there. The user is testing the flows and asks for resets between tests; reset = delete `WarehouseSale(+Item)`, `WarehouseReceipt`, warehouse movements/stock rows (back up first).
- Login credentials are not recorded here (public repo). Ask the user, or reset a password through the admin Users page.

### 11.7 Not done / ideas
- Statements-cron Railway service (user to remove), old chat code, ledger/statements wording still says GP in places for admin.
- Realtime ticks for "new customer order" and chat go to all packers of the relevant kind; no per-cell updates (whole page re-reads).
- The guided tour steps were only type-checked, not driven on mobile.
