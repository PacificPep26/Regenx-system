# RegenX Partner Hub

Central platform for RegenXLabs' wholesale distribution program. Partner stores prepay a deposit, stock inventory at wholesale, sell to their own customers, and a fulfillment partner (GP) packs and ships. The platform runs the money (prepaid credit, debt, shipping, weekly statements), stock, orders and payments for three roles.

Live: https://regenxsystem.up.railway.app (Railway, auto-deploys on push to `main`).

## Project summary (for a CV or portfolio)

**What it is.** A full-stack B2B wholesale and fulfillment platform built end to end by one developer, with AI coding agents used for implementation and review: product design, data model, money logic, UI, tests, deployment and operations.

**Scope at a glance** (counted from the repository)
- About 11,700 lines of TypeScript/React, 45 pages, 25 database models, 20 migrations, 14 test files with 76 passing tests, about 60 commits.
- Four roles (Admin, GP fulfillment, Partner owner, Partner staff) with strict per-store data isolation.
- Deployed on Railway with a Postgres database, deploy-on-push, and production data operations done through audited one-off scripts.

**Stack.** Next.js 15 (App Router, server actions, Turbopack), React 19, TypeScript, Tailwind CSS v4, Prisma 6, PostgreSQL 16, zod, JWT sessions (jose), bcrypt, Vitest, Playwright (screenshot and mobile checks), Docker for local Postgres, Railway for hosting.

**What was built and the engineering behind it**
- **Append-only money ledger.** All money is integer cents in an immutable `LedgerEntry` journal with three buckets (credit, outstanding debt, shipping). Balances are Postgres-trigger-maintained counters that tests assert equal the journal. Every money change locks the store row inside a transaction, so concurrent orders cannot overspend. Payments are allocated in a fixed order (debt, then shipping, then credit).
- **Inventory model.** Stores buy inventory in boxes (10 vials) or kits at wholesale, from a prepaid deposit. Customer orders reserve, ship and release units from the store's own stock through an append-only stock journal. Debt is capped by a hard limit of $10,000 (goods plus unpaid shipping), enforced inside the transaction and covered by tests. The first inventory purchase gets a one-time discount.
- **Weekly statements.** A scheduled job closes the previous Monday to Sunday week in New York time, creates one idempotent statement per store, and marks unpaid past-due statements overdue, which limits new ordering.
- **Fulfillment workflow.** Queue, SLA aging, pick list, packing, shipping with carrier, tracking and fee, per-unit GP earnings and payout requests, low-stock alerts.
- **Top-up payments.** Stores request funds and get payment instructions in a modal: crypto (USDT, with wallet address and generated QR code) or Wise (payment link and QR), each with its own fee, plus a WhatsApp support button with a prefilled message. The waiting screen updates the instant an admin records the payment, through a server-sent events stream. The admin records the payment through the normal ledger flow.
- **Live sync.** Sidebar badges and toasts poll a cached endpoint; a new event refreshes the open page once, skipping it while the user is typing or a dialog is open.
- **Premium REST API.** Per-store API keys (hashed, shown once, rate limited, idempotent on an external reference) to create and track orders.
- **Security and access control.** Every store query goes through central guards (`requireStore`, `requireStoreById`); role-based visibility (GP never sees wholesale prices); hashed password-reset tokens, session revocation, login throttling, audit log of money and admin actions.
- **Scale design.** Pagination and filtering in SQL, trigram indexes for search, bounded dashboards, a measured load test (10,000 orders, 200 stores, 5,000 products), per-instance caches documented with upgrade paths.
- **UI.** Mobile-first, flat design system (white with red and navy accents), in-app dialogs, responsive tables and boards, checked at 360 px.
- **Testing and operations.** Unit tests for the pure money rules and database integration tests for concurrency, cancellation refunds, statements, stock counters, inventory limits and top-ups. Playwright scripts for screenshots and mobile audits. Production changes through reviewed scripts run inside the container, in transactions, with checks after.

**Role and approach.** Defined the business rules with the client in Vietnamese, turned them into a ledger and inventory design, iterated on UI from client screenshots, and used Codex and Claude as coding agents under review (diff, typecheck, tests, screenshots) before every push.

Suggested CV line: *Built RegenX Partner Hub, a B2B wholesale and fulfillment platform (Next.js, TypeScript, PostgreSQL, Prisma) with an append-only money ledger, inventory and stock journals, weekly statements, multi-role access control, crypto and Wise top-up flows with real-time updates, 76 automated tests, deployed on Railway.*

## Run locally

```bash
docker compose up -d                 # Postgres on localhost:5434
cp .env.example .env                 # then set SESSION_SECRET / CRON_SECRET
pnpm install
pnpm prisma migrate deploy
pnpm db:seed                         # vial SKUs from the price list + demo users (SEED_DEMO=0 to skip demo)
pnpm dev
```

Demo logins (change the passwords after first login):

| Email | Role |
|---|---|
| admin@regenx.local | Admin (RegenX) |
| gp@regenx.local | GP fulfillment manager |
| alpha@partner.local | Owner, Alpha Peptides (Starter) |
| beta@partner.local | Owner, Beta Wellness (Premium) |

## Roles

- **Admin**: everything: stores, users, catalog prices, payments, top-up requests, adjustments, statements.
- **GP (FULFILLMENT)**: GP dashboard (queue, aging, pick list, per-store inventory), fulfillment board, read-only view of every store's orders and customers. Never sees wholesale money, only its own packing fee.
- **Partner owner / staff**: only their own store: dashboard, inventory, customer orders (form or CSV), customers, ledger, statements, reports, plan and API. Staff can be blocked from seeing money.

## Money rules (`lib/ledger.ts`, `lib/orders.ts`, `lib/inventory.ts`)

- Amounts are integer cents in an append-only `LedgerEntry` with three buckets: `CREDIT` (prepaid), `OUTSTANDING` (debt), `SHIPPING` (owed). Balance = sum of entries; `Store.creditCents/outstandingCents/shippingCents` are trigger-maintained caches, never written directly.
- The store deposit is $10,000. Dashboard shows credit minus outstanding; restoring the deposit needs `required - credit + outstanding + shipping`.
- Adding inventory charges the wholesale cost from credit first. The part above credit becomes outstanding and is stocked at once, as long as outstanding plus unpaid shipping stays within **$10,000**. Above that the order is rejected until the store adds funds.
- A store's first inventory purchase gets a one-time 5% discount. Customer orders take units from the store's stock and are not charged for goods again.
- Shipping is entered by GP when shipping, goes to the `SHIPPING` bucket and never reduces credit.
- Payments are allocated: outstanding, then shipping, then credit.
- Every money mutation runs in a transaction that locks the store row.

## Top-up payments

- The owner presses **Request top-up**; the suggested amount restores the deposit, rounded up to whole dollars.
- The modal shows how to pay: **crypto** (USDT on Ethereum to the wallet in `lib/constants.ts`, amount plus 0.6%) or **Wise** (payment link, amount plus a $10 exchange fee). Fees, wallet, Wise link and the WhatsApp support number are constants in `lib/constants.ts`.
- The admin gets a notification, receives the money, and records it on `/topups` with the base amount (the credit), not the fee. The store's waiting screen updates immediately (`/api/topup-status`, server-sent events from an in-memory bus; with several server instances switch to Postgres LISTEN/NOTIFY or Redis).

## Scheduled statements

`GET /api/cron/weekly-statements` (Bearer `CRON_SECRET`) runs every Monday 11:00 UTC, closes the previous week in New York time and issues statements. Check how it is scheduled in the hosting service before relying on it.

## Tests

```bash
pnpm test                                                       # unit tests
TEST_DATABASE_URL=postgresql://regenx:regenx@localhost:5434/regenx_test pnpm test   # + DB integration
```

Create the test DB once: `docker compose exec db psql -U regenx -c "CREATE DATABASE regenx_test;"`, then run `DATABASE_URL=<test url> pnpm prisma migrate deploy`. Tests truncate tables, so never point them at a real database.

## Catalog data

The wholesale price list is **confidential and gitignored**; without it `pnpm db:seed` loads `products.example.csv` sample rows. See [HANDOFF.md](HANDOFF.md) for business rules, the file map, UI rules and gotchas.
