# PocketLedger

**Take control of your money. One clear decision at a time.**

PocketLedger is a local-first personal finance and expense-management workspace built with Next.js, React, TypeScript, and IndexedDB. It tracks spending across accounts, plans monthly budgets, monitors recurring bills and subscriptions, grows savings goals from a contribution ledger, imports bank CSV statements through a review-first wizard, and explains every insight with the arithmetic behind it.

**[Open the Live Demo →](https://aliahasan399.github.io/Frontend-Project-pocketLedger/)** — deployed as a static site on GitHub Pages. [![Deploy to GitHub Pages](https://github.com/Aliahasan399/Frontend-Project-pocketLedger/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/Aliahasan399/Frontend-Project-pocketLedger/actions/workflows/deploy.yml)

No account, no application backend, no bank login. Your ledger lives in your browser, and every simulated integration is clearly labelled as simulated. The public site is a portfolio demo: please do not enter real bank credentials, card numbers, or other sensitive banking information.

[Architecture](docs/ARCHITECTURE.md) · [Data model](docs/DATA_MODEL.md) · [Financial calculations](docs/FINANCIAL_CALCULATIONS.md) · [CSV import](docs/CSV_IMPORT.md) · [Privacy & security](docs/SECURITY_AND_PRIVACY.md) · [Testing](docs/TESTING.md) · [Case study](docs/CASE_STUDY.md)

---

## Table of contents

1. [Product screenshots](#product-screenshots)
2. [The problem](#the-problem)
3. [What PocketLedger does](#what-pocketledger-does)
4. [Technology stack](#technology-stack)
5. [Architecture overview](#architecture-overview)
6. [Local-first data architecture](#local-first-data-architecture)
7. [Financial calculation approach](#financial-calculation-approach)
8. [Transaction types](#transaction-types)
9. [Multi-currency behaviour](#multi-currency-behaviour)
10. [CSV import architecture](#csv-import-architecture)
11. [Privacy and security boundaries](#privacy-and-security-boundaries)
12. [Plaid integration limitations](#plaid-integration-limitations)
13. [Getting started](#getting-started)
14. [Available scripts](#available-scripts)
15. [Testing](#testing)
16. [Production build](#production-build)
17. [Deployment (GitHub Pages)](#deployment-github-pages)
18. [Project structure](#project-structure)
19. [Design system and accessibility](#design-system-and-accessibility)
20. [Known limitations](#known-limitations)
21. [Roadmap](#roadmap)
22. [Documentation index](#documentation-index)
23. [Regenerating screenshots](#regenerating-screenshots)
24. [Honesty statement](#honesty-statement)

---

## Product screenshots

All screenshots below were captured from the running production build with the seeded **Salaried employee** demo scenario on 18 December 2026. Demo data is fictional.

### Landing page
![PocketLedger landing page with editorial headline and dashboard preview](docs/screenshots/landing-page.png)

### Dashboard — light theme
![PocketLedger dashboard in the light theme](docs/screenshots/dashboard-light.png)

### Dashboard — dark theme
![PocketLedger dashboard in the dark theme](docs/screenshots/dashboard-dark.png)

### More of the workspace

| | |
|---|---|
| ![Transactions ledger](docs/screenshots/transactions.png) **Transactions** — search, filters, bulk actions | ![CSV import wizard](docs/screenshots/csv-import.png) **CSV import** — preview before mapping |
| ![Budgets](docs/screenshots/budgets.png) **Budgets** — thresholds and usage | ![Reports and analytics](docs/screenshots/analytics.png) **Reports** — seven report sections |
| ![Accounts](docs/screenshots/accounts.png) **Accounts** — balances and activity | ![Savings goals](docs/screenshots/savings-goals.png) **Savings goals** — contribution-ledger progress |
| ![Recurring payments](docs/screenshots/recurring.png) **Recurring payments** — schedules and subscription calculator | ![Insights](docs/screenshots/insights.png) **Insights** — explainable observations, forecast, anomaly check |
| ![Financial calendar](docs/screenshots/calendar.png) **Calendar** — bills, budgets, goals, reminders | ![Command palette](docs/screenshots/command-palette.png) **Command palette** — global search (`Ctrl/⌘ K`) |
| ![Onboarding](docs/screenshots/onboarding.png) **Onboarding** — six-step setup | ![Settings](docs/screenshots/settings-data.png) **Settings** — backups, demo scenarios, reset |

### Mobile (390 × 844 CSS pixels, captured at 2× device scale)

| | | |
|---|---|---|
| ![Mobile dashboard](docs/screenshots/mobile-dashboard.png) | ![Mobile transactions](docs/screenshots/mobile-transactions.png) | ![Mobile reports](docs/screenshots/mobile-reports.png) |

---

## The problem

Money is hard to see when it lives in ten places. People forget small purchases, lose track of spending across cash, bank accounts, cards, and wallets, set budgets once and never check them, get surprised by subscription renewals, and only notice overspending after the month is over. Organising bank statements by hand is tedious, and most finance apps ask you to hand over bank credentials before you understand what they do with your data.

PocketLedger approaches the problem as a **ledger and calculation** problem, not a dashboard-skin problem:

- One clear ledger across every account, with transfers that never inflate income.
- Budget and savings maths that is defined once, tested, and reused everywhere.
- A review-first CSV import wizard instead of a blind upload button.
- Insights that state their calculation and stay silent when the data is not there.
- Honest privacy language: local-first, not encrypted at rest, and no pretend bank connections.

---

## What PocketLedger does

- **Onboarding (6 steps)** — name, base currency, locale, date format, number grouping, first day of the week, theme, optional income estimate, optional first budget, and a choice of sample data, bank CSV import, or an empty workspace.
- **Dashboard** — total balance across active accounts (with manual currency conversion), income, expenses, net cash flow, savings rate, previous-period comparisons, spending chart with daily/weekly/monthly grouping and a compare overlay, category breakdown, budget progress, upcoming payments with one-click “Mark paid”, savings goals, recent transactions, and rule-based smart insights.
- **Transactions** — add, edit, duplicate, delete (with undo), quick expense entry, search across description/merchant/notes/tags/category/account, type/category/account/date/tag filters, sortable columns, pagination (12/25/50), bulk select, bulk categorize, bulk delete with confirmation and undo, CSV export of filtered/selected rows, monthly summary export, and duplicate warnings.
- **Accounts** — cash, bank, savings, credit card, wallet, and other accounts; opening balances; colour and icon; activity drawer; archive/unarchive; delete only when unused; and a **simulated** “Connect demo bank” provider with three clearly labelled demo institutions.
- **Budgets** — monthly calendar-month budgets, weekly 7-day blocks anchored on a start date, custom date ranges, per-category or overall limits, configurable warning threshold, exceeded/over-budget states, and suggestions built only from real history.
- **Recurring payments** — weekly, biweekly, monthly, bimonthly, quarterly, yearly, and custom-day intervals anchored to a start date (so a 31st never drifts after February), upcoming and overdue alerts, record-payment workflow, pause/resume/cancel, and a subscription cost calculator.
- **Savings goals** — target, optional target date and monthly plan, colour/icon, contribution ledger with history and undo, required-monthly calculation, projected completion date, and a milestone notification when a goal is reached.
- **Financial calendar** — month and week views with recurring bills, subscriptions, expected income, budget period starts, goal target dates, recorded contributions, and personal reminders.
- **Reports** — income vs expenses & net cash flow, cash flow breakdown, category analysis, merchant analysis, budget performance, savings performance, and recurring expense analysis, with date range / account / category / type filters and accessible chart summaries.
- **Insights** — deterministic observations (category changes ≥ 10 % and ≥ ৳500 vs the previous period, budget warnings, recurring due soon/overdue, largest category, highest spending weekday, savings contribution trend, near-complete goals), a month-end cash-flow forecast with stated assumptions, and robust spending-anomaly detection (median + MAD) that waits for at least six prior expenses in a category.
- **Settings** — profile & regional formats, manual exchange rates, light/dark/system theme, reduced motion, notification preferences, categories (with reassign-before-delete), deterministic categorization rules (with apply-to-uncategorized / explicit overwrite), demo scenarios, JSON backup/restore, CSV exports, clear demo data, reset, and a plain-language privacy summary.
- **Workspace UX** — collapsible sidebar, context top bar with shared reporting-period selector, command palette with global search, notification centre, quick-add menu, toasts, mobile bottom navigation + More sheet + drawer, keyboard shortcuts (`N`, `Q`, `/`, `Ctrl/⌘ K`, `?`, `Esc`), skip link, and focus-visible rings.
- **Onboarding & demo data** — four deterministic scenarios (salaried employee, university student, freelancer with irregular BDT/USD income, household) generated relative to today so charts, budgets, and reminders always have live data.

---

## Technology stack

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 16.5** (App Router), React 19 | File-based routing, static prerendering of every route, built-in font optimisation |
| Language | **TypeScript 5** (strict) | Domain types, discriminated unions, no `any` in application code |
| Styling | **Tailwind CSS v4** + CSS custom-property tokens | One token source for light and dark themes; no hard-coded component colours |
| UI primitives | **Radix UI** via shadcn-style components (`src/components/ui`) | Accessible dialogs, menus, tabs, selects, switches, sheets |
| Icons | **Lucide React** | One icon family; stored icon keys resolve through a stable map |
| Animation | `tw-animate-css`, CSS transitions, reduced-motion media query | Small purposeful motion only |
| State | **Zustand** (UI shell state only) + Dexie `useLiveQuery` for data | Data lives in IndexedDB; the store never holds domain collections |
| Persistence | **Dexie 4** over IndexedDB | Typed tables, indexes, transactions, `liveQuery` |
| Validation | **Zod 4** | Runtime validation at every repository and backup boundary |
| Forms | **React Hook Form** + `@hookform/resolvers` | Focused transaction form with inline validation |
| Charts | **Recharts 3** | Responsive SVG charts wrapped in an accessible `ChartFrame` |
| Dates | **date-fns 4** | Deterministic calendar maths on local `YYYY-MM-DD` strings |
| CSV | **PapaParse 5** | Robust parsing/unparsing of quoted fields and delimiters |
| Notifications | **Sonner** | Toast feedback incl. undo actions |
| Search palette | **cmdk** | Command palette with grouped results |
| Testing | **Vitest 5**, Testing Library, `fake-indexeddb`, **Playwright 1.66** | Unit, repository, component, and end-to-end coverage |

Runtime dependencies are listed in `package.json`; there is no backend, analytics, or server SDK.

---

## Architecture overview

```text
Browser
├── Next.js App Router (all routes statically prerendered)
│   ├── /  /docs  /privacy            → server-rendered marketing & docs
│   ├── /onboarding                   → client wizard (IndexedDB)
│   └── /app/*                        → client AppShell + feature views
│
├── AppShell (client gate)
│   ├── useAppData()  ── Dexie useLiveQuery ──► IndexedDB  (12 tables)
│   ├── AppDataProvider + FormattersProvider (sync snapshot for all children)
│   ├── App-wide dialogs: command palette, notifications, transaction, quick expense
│   └── Global shortcuts, theme sync, generated-alert sync
│
├── Feature views (src/features/*)    → read snapshot, call repositories
│
├── Repositories (src/lib/repositories) → Zod validation → Dexie transactions
│
├── Pure calculation modules (src/lib/calculations, insights, csv)
│   └── no React, no Dexie — unit tested directly
│
└── Dexie database “pocketledger”
    preferences · accounts · categories · transactions · budgets · recurringPayments
    savingsGoals · savingsContributions · categorizationRules · notifications
    exchangeRates · reminders
```

Key decisions:

- **Static shell, client data.** Every route prerenders; `/app/*` routes render a client `AppShell` that gates on a hydration-safe `useIsClient()` hook, so IndexedDB is never touched during server rendering and Recharts only mounts in the browser.
- **One workspace snapshot, shared through context.** `AppShell` runs a single `loadAppData()` live query. `AppDataProvider` hands that snapshot synchronously to every child, so dialogs and forms opened inside the shell capture correct defaults on their first render (a bug caught by the Playwright suite).
- **Repositories own integrity.** UI code never calls Dexie directly. Repositories validate entities with Zod, refuse unsafe operations (deleting an account with history, deleting a used category without reassignment, double-recording a recurring payment) and raise typed `DomainError`s with user-safe messages.
- **Pure financial engine.** Balances, cash flow, budget usage, recurring schedules, goal progress, currency conversion, CSV normalisation, insights, forecast, and anomaly detection are pure functions in `src/lib`, covered directly by unit tests.
- **The UI store holds UI only.** `useUIStore` (Zustand, partly persisted with no-op storage on the server) tracks sidebar state, dialogs, and the shared reporting period — never transactions or balances.

Full details: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

---

## Local-first data architecture

- **IndexedDB database `pocketledger`** (via Dexie) stores all financial data in 12 tables. Indexes are declared per table (date, type, category, account, status, due date, tags, and so on).
- **localStorage** stores only interface preferences: theme (`pocketledger:theme`), reduced motion (`pocketledger:reduced-motion`), sidebar/period state (`pocketledger:ui`).
- **Atomic writes.** Multi-step operations — category reassignment, JSON restore, CSV import + notification, recording a recurring payment + advancing its schedule, contributions that complete a goal — execute inside single Dexie transactions.
- **Live updates.** Any repository write re-runs the snapshot query and every screen updates immediately; no manual refresh.
- **Backups.** Settings → Data exports a versioned JSON file (`app: "pocketledger"`, `version: 1`, `exportedAt`, `data`) containing every table. Restore validates the entire file with Zod and shows a summary before replacing all tables atomically. Invalid files are rejected without touching data.
- **Lifecycle.** Demo scenarios replace workspace data while keeping preferences. “Clear demo data” removes records created by demo scenarios and simulated banks without touching user-created records. “Reset application data” wipes every table and restarts onboarding.

Full details: **[docs/DATA_MODEL.md](docs/DATA_MODEL.md)**.

---

## Financial calculation approach

- **Money is stored as integer minor units** (`amountMinor`), e.g. ৳1,250.50 → `125050`. Direction comes from the transaction `type`, and amounts are always positive. Parsing accepts currency symbols, thousands separators, and both decimal conventions; formatting uses `Intl.NumberFormat` with your chosen grouping (South Asian `1,20,000` or Western `120,000`).
- **Account balance** = opening balance + income + refunds + transfers in − expenses − transfers out. Transfers use the received amount (`transferAmountMinor`) on the destination account when a transfer crosses currencies.
- **Income, expenses, net cash flow:** income = Σ income; net expenses = Σ expenses − Σ refunds; net cash flow = income − net expenses; savings rate = net ÷ income × 100 (null when income is zero). **Transfers are excluded from all three.**
- **Periods:** this month, last month, last 30 days, last 3 months, this year, all time, and custom ranges with inclusive day boundaries. Comparisons always use an equivalent previous window (previous calendar month for month presets; same number of preceding days for rolling/custom ranges). All-time has no comparable previous period.
- **Budgets:** eligible expenses in the budget’s window and category, minus refunds, converted to the budget currency. Income and transfers never count. Usage = net spend ÷ limit × 100; status is *exceeded* above 100 %, *warning* at or above the threshold, otherwise *on track*. Foreign transactions with no manual rate are excluded and counted.
- **Recurring schedules** are anchored to their start date: weekly +7n days; biweekly +14n; monthly/bimonthly/quarterly/yearly via calendar months; custom +interval·n days. Monthly and yearly equivalents use average calendar lengths (365.25 days per year): weekly ×365.25/7/12, quarterly ÷3, etc.
- **Savings goals:** saved = Σ contributions in the contribution ledger (never a stored total); progress = saved ÷ target × 100; required monthly = remaining ÷ (days left ÷ 30.4375); projected completion = today + ⌈remaining ÷ monthly plan⌉ months. Reaching the target sets status to completed and creates one notification.
- **Currency conversion:** manual rates only. A converter resolves direct, inverse, and two-step rates through the base currency; rounding is to the nearest minor unit. Amounts in a currency without a rate are never added at face value — they are reported separately.

Full definitions and edge cases: **[docs/FINANCIAL_CALCULATIONS.md](docs/FINANCIAL_CALCULATIONS.md)**.

---

## Transaction types

| Type | Effect on income/expense | Effect on account balance | Category | Notes |
|---|---|---|---|---|
| **Expense** | Adds to expenses | Decreases source account | Expense category or uncategorized | Used by budgets, category/merchant reports |
| **Income** | Adds to income | Increases account | Income category or uncategorized | Savings rate uses recorded income only |
| **Refund** | Reduces expenses in its category; counted in gross refunds | Increases account | Usually the original expense category | Filing a credit row containing “refund/reversal” in CSV import creates a refund |
| **Transfer** | Excluded from income, expenses, and budgets | Decreases source, increases destination | None (enforced) | Same-account transfers are rejected; cross-currency transfers ask for the amount received in the destination currency |

---

## Multi-currency behaviour

- Supported currencies: **BDT, USD, EUR, GBP, INR, CAD, AUD**, with localized symbols and two decimal places.
- Each account, transaction, budget, goal, and recurring rule carries its own currency. The **base currency** only controls reporting.
- **Never added blindly:** foreign balances are converted only when a manual rate exists (`1 USD = 122.5 BDT`, for example); otherwise each currency is shown separately and the dashboard explains why.
- Manual rates are stored locally with an effective date and `source: "manual"`. One rate per currency pair is kept (saving the inverse replaces the opposite pair). No live rates are fetched or invented.
- Budgets evaluate foreign-currency transactions by converting them into the budget’s currency; transactions that cannot be converted are flagged on the budget card.

---

## CSV import architecture

A seven-step wizard (`src/features/transactions/csv-import-wizard.tsx`) over a pure service layer (`src/lib/csv/*`):

1. **Upload** — `.csv` only, ≤ 2 MB, ≤ 5,000 data rows, non-empty, BOM stripped.
2. **Preview** — file name/size, row & column counts, delimiter, parse warnings/errors, first five raw rows.
3. **Map columns** — auto-suggested mapping for Date, Description, Merchant, Amount, Debit, Credit, Category, Account, Currency; every mapping is editable. Choose the target account and confirm a date format.
4. **Normalise** — strict date parsing with round-trip validation (31/02 is rejected), ambiguous formats (`03/04/2026`) are **never guessed** — the user must pick the format; signed amounts and debit/credit pairs supported; quoted fields and numbers like `"৳1,250.50"` handled; credit rows with refund keywords become refunds.
5. **Duplicates** — a fingerprint of date, amount, direction, and normalised wording flags matches against the existing account and repeats inside the same file. Strategy: skip (default), choose each row, or import all.
6. **Import** — valid rows are validated again and written with a completion notification in **one Dexie transaction**; invalid rows are skipped and listed.
7. **Result** — counts for imported, skipped duplicates, total rows, invalid rows; downloadable CSV error report with row numbers, issues, and the original raw columns.

Exports: all/filtered/selected transactions as CSV (signed amounts so files can be re-imported), a monthly summary CSV, and the import issue report.

Full details: **[docs/CSV_IMPORT.md](docs/CSV_IMPORT.md)**.

---

## Privacy and security boundaries

- **Local-first:** all financial data stays in this browser’s IndexedDB; preferences in localStorage. There is no PocketLedger account, backend, analytics, advertising, or error-reporting SDK, and the app makes no runtime network requests for data.
- **No encryption-at-rest claim.** Browser storage is not automatically encrypted. Anyone using this browser profile can read the data, and clearing site data deletes it. Export a JSON backup before clearing browser storage.
- **Simulated integrations stay labelled.** “Connect demo bank” adds sample accounts from demo institutions with a “Demo” badge and a notice that no bank was contacted. Demo scenarios tag every record as demo.
- **No secrets in the repo.** The only environment variables are optional `NEXT_PUBLIC_*` link destinations for the landing page.
- **Static hosting:** the public demo is a static export on GitHub Pages. GitHub serves the HTML, CSS, JS, and font files and may keep standard access logs under its own privacy statement; PocketLedger adds no analytics or tracking, and ledger data never leaves the browser. IndexedDB and localStorage are scoped to the production origin, so the live site has its own workspace separate from `localhost`.
- **Portfolio demo notice:** the landing page, onboarding, privacy page, and Settings → Privacy ask visitors not to enter real bank credentials, card numbers, or other sensitive banking information. All demo data is fictional.

Full details: **[docs/SECURITY_AND_PRIVACY.md](docs/SECURITY_AND_PRIVACY.md)**.

### Plaid integration limitations

Plaid is **not integrated** and the UI says so. Real Plaid requires a trusted server to:

- create Link tokens (`/link/token/create`),
- exchange the public token for an access token (which must never reach the browser),
- store access tokens encrypted,
- fetch and sync transactions (including webhook handling).

Putting Plaid secrets in browser code would expose them, so PocketLedger ships only a provider abstraction (`src/lib/integrations/bank-provider.ts`):

- **`demo-institutions`** — available; adds simulated accounts and transactions locally.
- **`plaid-sandbox`** — disabled by design, with the boundary explained in the connect dialog and Settings → Privacy.

A future server-backed provider implementing the same interface could replace the demo provider without changing the UI. Until then, nothing in PocketLedger should be read as a real bank connection.

---

## Getting started

### Prerequisites

- **Node.js 20.9 or newer** and npm (developed and verified on Node 26.5 and npm 11).
- A Chromium-based browser (Chrome, Edge) for the end-to-end tests; they use the installed Chrome channel, so no Playwright browser download is required. If Chrome is not installed, run `npx playwright install chromium` and remove `channel: "chrome"` from `playwright.config.ts`.

### Installation

```bash
git clone https://github.com/Aliahasan399/Frontend-Project-pocketLedger.git
cd Frontend-Project-pocketLedger
npm install
npm run dev
```

Open <http://localhost:3000>. The first visit to `/app` redirects to `/onboarding`, where you can start empty, import a CSV, or load a demo scenario.

### Environment configuration

No environment variables are required. Optional values in `.env.local`:

| Variable | Purpose | Default |
|---|---|---|
| `NEXT_PUBLIC_GITHUB_URL` | GitHub URL used by landing/footer/docs links | This repository |
| `NEXT_PUBLIC_PORTFOLIO_URL` | Personal portfolio link in the footer (hidden when empty) | empty |
| `NEXT_PUBLIC_SUPPORT_URL` | Reserved support link | empty |

All data is stored locally; neither development nor production requires an API key or database.

---

## Available scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the Next.js dev server (Turbopack) |
| `npm run build` | Create an optimised production build |
| `GITHUB_PAGES=true npm run build` | Create the static GitHub Pages export in `out/` (in PowerShell set `$env:GITHUB_PAGES='true'` before `npm run build`) |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint (`eslint`) |
| `npm run typecheck` | Type-check with `tsc --noEmit` |
| `npm run test` | Run all Vitest unit, repository, and component tests once |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:e2e` | Run Playwright tests against `next start` on port 3100 (run `npm run build` first) |
| `node scripts/capture-screenshots.mjs` | Recapture `docs/screenshots/` against a server on port 3100 (or `BASE_URL`) |

---

## Testing

```bash
npx next typegen          # generate Next.js route types on a clean checkout
npx tsc --noEmit          # TypeScript
npx eslint src            # ESLint (errors and warnings)
npx vitest run            # 174 tests / 12 files
npm run build             # production build
npx playwright test       # 17 end-to-end tests / 6 spec files (needs a prior build)
```

Verified results for this release:

- **TypeScript:** passes with no errors.
- **Vitest:** **174 / 174** tests pass across 12 files — money formatting/parsing, date periods, account balances & currency conversion, cash-flow summaries, series bucketing, budgets, recurring schedules & equivalents, goals, rule-based categorisation, CSV parsing/mapping/normalisation/duplicates/export, demo-scenario integrity, Dexie repositories & backups (against `fake-indexeddb`), insights/forecast/anomalies, transaction form schema, and component tests for shared UI primitives, theme controls, and the landing walkthrough.
- **Playwright:** **17 / 17** tests pass against the production build in headless Chrome at 1440×900 and 390×844 — onboarding (demo and empty paths), add/duplicate/edit/reload/delete+undo, quick expense, dashboard totals, transfer neutrality, budget thresholds with a custom category, recurring create/record/pause/resume, goal contributions to completion, CSV import (invalid file, ambiguous dates, atomic import, error report download, duplicate review), JSON backup export/validation/restore, command palette, keyboard shortcuts, theme persistence, notifications, all desktop and mobile routes without horizontal overflow, and mobile navigation flows.
- **Production build:** all 15 routes prerender successfully.
- **GitHub Pages static export:** `GITHUB_PAGES=true npm run build` succeeds and writes all 14 page routes, `404.html`, `.nojekyll`, favicon, base-path-prefixed assets, and client-router prefetch payloads to `out/`. The export passed **72 / 72** checks against a local static server at `/Frontend-Project-pocketLedger/`, and the deployed site at <https://aliahasan399.github.io/Frontend-Project-pocketLedger/> passed **72 / 72** live browser checks.
- **CI/CD:** `.github/workflows/deploy.yml` runs type generation, TypeScript, ESLint, Vitest, the Pages static export, output verification, upload, and deploy on every push to `main`.

Test files live next to their subject (`src/**/__tests__/*.test.ts[x]`) and in `tests/e2e/`. Details, coverage notes, and limitations: **[docs/TESTING.md](docs/TESTING.md)**.

---

## Production build

```bash
npm run build
npm run start        # serves on http://localhost:3000
```

The production `next start` server is only needed to serve the statically prerendered pages; all persistence and computation happen in the browser. Local builds keep root-relative URLs and do not use the GitHub Pages base path.

---

## Deployment (GitHub Pages)

**Live site:** <https://aliahasan399.github.io/Frontend-Project-pocketLedger/> (HTTPS enforced, publishing source **GitHub Actions**).

| Aspect | How it works |
|---|---|
| Static export | `GITHUB_PAGES=true npm run build` enables `output: "export"`, `basePath: "/Frontend-Project-pocketLedger"`, `trailingSlash: true`, and `images.unoptimized: true` in `next.config.ts`, emitting the site to `out/`. `public/.nojekyll` ships in the artifact so GitHub Pages serves the `_next` directory. |
| Local vs Pages builds | `npm run dev`, `npm run build`, and `npm run start` do not set the flag, so local development and Playwright keep root-relative `/` URLs. The Pages build uses the repository sub-path; all `next/link` routes, App Router navigation, fonts, favicon, and `_next` assets are prefixed automatically (no raw root-relative asset paths exist). |
| Routes | Every route is prerendered to `out/<route>/index.html`; `out/404.html` serves the custom not-found page for unknown URLs. Trailing slashes make nested routes work on direct load and refresh without JavaScript redirects. |
| Workflow | `.github/workflows/deploy.yml` runs on every push to `main` and on `workflow_dispatch`. The **build** job installs from `package-lock.json`, runs `next typegen`, `tsc --noEmit`, `eslint src`, `vitest run`, configures Pages, builds the static export, verifies route files, assets, base path, and prefetch payloads, and uploads the Pages artifact with `actions/upload-pages-artifact@v5`. The **deploy** job (`needs: build`, `github-pages` environment) deploys with `actions/deploy-pages@v5` using OIDC. |
| Permissions & concurrency | Workflow default is `contents: read`; the deploy job alone receives `pages: write` and `id-token: write` (the build job gets `pages: read` for `configure-pages`). Concurrency group `github-pages` queues newer deployments instead of cancelling one mid-deploy. No repository secrets or external deployment services are used. |
| Hosting limitations | GitHub Pages is static-only: there is no Node server, SSR, ISR, API route, or image optimizer. PocketLedger needs none of these because all persistence and calculations run in the browser. IndexedDB and localStorage are tied to the production origin and browser profile: each visitor has a private local workspace, not a shared or synced account. GitHub may keep standard access logs as the static host; no analytics were added. |
| Demo safety | This is a portfolio demo. The landing page, onboarding, privacy page, and Settings → Privacy ask visitors not to enter real bank credentials, card numbers, or other sensitive banking information. Plaid remains disabled and bank connections remain simulated. |

To reproduce the Pages build locally, run `GITHUB_PAGES=true npm run build` on a POSIX shell (or `$env:GITHUB_PAGES='true'; npm run build` in PowerShell) and serve `out/` at the `/Frontend-Project-pocketLedger/` path. The workflow builds on `ubuntu-latest` and verifies the exported output before deploying.

---

## Project structure

```text
pocketledger/
├── .github/workflows/deploy.yml # GitHub Pages build, verification, and deploy
├── docs/                      # technical documentation & screenshots
├── public/.nojekyll           # keep _next assets served verbatim on GitHub Pages
├── scripts/capture-screenshots.mjs
├── tests/e2e/                 # Playwright specs + helpers
├── src/
│   ├── app/                   # App Router routes
│   │   ├── page.tsx           # landing page
│   │   ├── docs/, privacy/    # documentation hub, privacy page
│   │   ├── onboarding/        # first-run wizard
│   │   └── app/               # workspace routes + error boundary
│   ├── components/
│   │   ├── ui/                # shadcn-style Radix primitives
│   │   ├── layout/            # AppShell, Sidebar, Topbar, MobileNav
│   │   ├── shared/            # Money, PageHeader, EmptyState, dialogs, palette…
│   │   ├── charts/            # ChartFrame, tooltip, chart tokens
│   │   └── theme/             # pre-hydration theme script
│   ├── features/              # accounts, budgets, calendar, dashboard, goals,
│   │                          # insights, landing, onboarding, recurring,
│   │                          # reports, settings, transactions
│   ├── hooks/                 # use-app-data, use-format, use-is-client, …
│   ├── lib/
│   │   ├── db/                # Dexie schema, defaults, Zod schemas, snapshot loader
│   │   ├── repositories/      # validated CRUD, backups, goals, recurring, rules…
│   │   ├── calculations/      # pure finance engine
│   │   ├── csv/               # parse, mapping, normalise, export, import service
│   │   ├── insights/          # insights, forecast, anomaly detection
│   │   ├── notifications/     # local alert generator
│   │   ├── integrations/      # bank-provider boundary (demo + disabled Plaid)
│   │   ├── seed/              # demo scenarios + loaders
│   │   ├── formatting/, dates/, theme.ts, icons.ts, errors.ts, utils.ts
│   ├── stores/ui-store.ts     # UI-only Zustand store
│   ├── constants/             # site config, currencies, default categories, nav
│   ├── types/                 # domain & UI types
│   └── test/                  # Vitest setup & fixtures
├── playwright.config.ts
├── vitest.config.mts
└── next.config.ts
```

---

## Design system and accessibility

- **Identity:** premium editorial fintech — warm ledger-paper background with deep evergreen ink in light mode; deep pine charcoal with a mint primary in dark mode. `Instrument Serif` is reserved for display headlines; `Geist` (UI) and `Geist Mono` complete the type system, with tabular numerals for money.
- **Tokens:** all colours, radii, chart colours, and semantic success/warning/danger/info roles are CSS custom properties in `src/app/globals.css`, consumed through Tailwind v4's `@theme inline`. Both themes receive the same tokens.
- **Status is never colour-only:** pills carry text labels and icons; category markers pair colour with names and icons.
- **Accessibility:** semantic landmarks, skip link, labelled form controls with inline error messages, Radix dialogs/menus with focus management, keyboard shortcuts that ignore typing targets, chart `role="img"` labels plus screen-reader data tables, visible `focus-visible` rings, `prefers-reduced-motion` support and an in-app reduced-motion switch.
- **Motion:** short, functional transitions only (dialogs, sidebar width, progress bars, accordions). No decorative parallax or scroll hijacking.

---

## Known limitations

- **Single-browser, single-workspace.** No accounts, cloud sync, or multi-device storage. Clearing site data or switching browsers loses the ledger unless you exported a backup.
- **Not encrypted at rest.** IndexedDB and localStorage are readable by anyone with access to this browser profile; there is no passcode lock, encryption, or secure enclave.
- **No real bank connectivity.** Plaid is disabled; demo institutions are simulated. Real integration needs server-side token handling.
- **Manual exchange rates only.** No live FX feed or rate history; one rate per pair. Cross-currency transfers ask for the received amount manually.
- **CSV limits.** One file at a time, `.csv` only, ≤ 2 MB / 5,000 rows. XLSX/OFX/QIF are not supported. The Account column is kept as a note — the file imports into one chosen account. Duplicate detection is a heuristic (date, amount, direction, normalised wording). Refunds are detected by keyword on credit rows.
- **Budget semantics.** No rollover or carry-forward; monthly budgets follow calendar months; default warning threshold is 80 % and is configurable per budget.
- **Recurring payments are never auto-posted** (by design). Overdue and reminder states depend on the app being opened; browser notifications are only sent while a tab is open after you explicitly enable them — there is no service worker or push server.
- **Forecast and insights are deterministic heuristics.** Fixed thresholds, an average-365.25-day year for recurring equivalents, and a simple 90-day variable-spending average for the forecast. They are planning aids, not financial advice.
- **Goal contributions are ledger entries**, not account transfers. Move money with a transfer first if you want balances to reflect it. Goal currency locks after the first contribution.
- **Timezone preference is stored but not applied.** Dates are local calendar dates (`YYYY-MM-DD`) computed with the browser's local timezone.
- **Performance:** the workspace snapshot loads all tables into memory (loaded through Dexie), and the transaction table is paginated rather than virtualised — comfortable for personal-scale ledgers and the 5,000-row import cap, not for millions of rows.
- **No formal accessibility certification.** The UI follows WCAG 2.2 AA practices and was exercised with keyboard flows and semantic queries in Playwright, but no manual screen-reader or third-party audit has been recorded.
- **Static hosting only.** GitHub Pages has no Node runtime, so server-side rendering, API routes, ISR, and runtime image optimization are unavailable. PocketLedger is fully static and needs none of them; real bank sync would require adding a separate backend. CI does not run Playwright (it runs typegen, TypeScript, ESLint, Vitest, and the Pages static export), so E2E remains a local check using installed Chrome.
- **Production origin is separate.** The live site stores data under `https://aliahasan399.github.io`, separate from `localhost`; nothing syncs across devices or browser profiles. GitHub may keep standard access logs as the static host.
- **Browser coverage:** Playwright runs on installed Chrome only (desktop and Chromium mobile emulation); Firefox and WebKit are not configured.
- **No license file** is included yet — add one before redistributing.

---

## Roadmap

- Server-side Plaid Sandbox provider with secure Link-token, token-exchange, and webhook routes; encrypted access-token storage.
- Optional passphrase-encrypted local vault with auto-lock.
- Live FX provider with timestamped rates and historical rate table, plus automatic cross-currency transfer conversion.
- Budget rollovers, templates, and custom recurring budget anchors.
- Opt-in automatic posting of recurring payments, and service-worker/browser push reminders.
- CSV: XLSX/OFX/QIF support, multi-account mapping from a file, saved mapping profiles, import-batch undo, and background parsing in a Web Worker.
- Goals linked to account transfers automatically; split expenses across categories; local receipt attachments with size limits.
- Shared household mode (requires a sync backend or CRDT layer).
- Virtualised tables for very large datasets; persisted report filters.
- axe-core automation, Firefox/WebKit projects, real-device mobile passes, and visual-regression snapshots.
- Interface localisation (including Bengali UI strings) — formats are already locale-driven.

---

## Documentation index

| Document | What it covers |
|---|---|
| [README.md](README.md) | This overview |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Routes, shell, component & feature organisation, data flow, state, repositories, integration boundaries, static export & GitHub Pages deployment |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | All 12 IndexedDB tables, entities, relationships, Zod validation, versioning, data lifecycle |
| [docs/FINANCIAL_CALCULATIONS.md](docs/FINANCIAL_CALCULATIONS.md) | Minor units, balances, cash flow, transfers, refunds, budgets, goals, recurring maths, FX, date windows, edge cases |
| [docs/CSV_IMPORT.md](docs/CSV_IMPORT.md) | Wizard, validation, mapping, date detection, debit/credit, duplicates, atomic import, error reports, exports |
| [docs/SECURITY_AND_PRIVACY.md](docs/SECURITY_AND_PRIVACY.md) | Local-first model, storage limits, no encryption claim, simulated vs real banking, export/deletion, GitHub Pages hosting privacy |
| [docs/TESTING.md](docs/TESTING.md) | Unit, repository, component and Playwright strategy, CI, static export and live verification, commands, verified results, browser coverage, limits |
| [docs/CASE_STUDY.md](docs/CASE_STUDY.md) | Portfolio case study: problem, design, architecture, complex challenges, decisions, limitations, next steps |

---

## Regenerating screenshots

```bash
npm run build
npm run start -- -p 3100     # in one terminal
node scripts/capture-screenshots.mjs   # in another; uses installed Chrome via Playwright
```

The script walks the landing page, onboarding, the seeded demo workspace in light and dark themes, every major page, the CSV import preview, the command palette, and four mobile screens, saving PNGs to `docs/screenshots/`.

---

## Honesty statement

PocketLedger is a frontend engineering portfolio project, not a regulated financial product. All demo data is fictional. No real bank is connected, no live exchange rates are used, no AI service analyses your transactions, and no performance, user, or business metrics are claimed without a reproducible measurement. Where something is simulated or limited, the interface and these documents say so.
