# PocketLedger

PocketLedger is a local-first personal finance app built with Next.js, React, TypeScript, and IndexedDB. It tracks accounts and transactions, runs budgets and recurring bills, records savings goal contributions, imports bank CSV files, and builds reports from a single transaction ledger. All data stays in the browser.

I built it as a portfolio project to work through the parts of frontend engineering I care about most: correct financial calculations, browser-side persistence, careful form and import flows, accessibility, and a static deployment pipeline.

**[Open the Live Demo →](https://aliahasan399.github.io/Frontend-Project-pocketLedger/)** — hosted on GitHub Pages. [![Deploy to GitHub Pages](https://github.com/Aliahasan399/Frontend-Project-pocketLedger/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/Aliahasan399/Frontend-Project-pocketLedger/actions/workflows/deploy.yml)

There is no sign-up, application backend, or bank login. The public site is a portfolio demo with fictional sample data, so please do not enter real bank credentials, card numbers, or other sensitive banking information.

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
24. [A note on scope](#a-note-on-scope)

---

## Product screenshots

These screenshots were taken from the production build with the seeded **Salaried employee** demo scenario on 18 December 2026. The data is generated for the demo.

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

Personal finance is mostly a bookkeeping problem before it is a charting problem. A balance has to account for opening balances, income, expenses, refunds, and transfers. A budget has to agree with what was actually spent in that category and period. A CSV export from a bank needs to be checked before rows become ledger data.

A lot of finance apps either skip those details or hide them behind a bank login. PocketLedger keeps the model explicit: one ledger, one set of calculation functions, reviewable imports, and local storage with its limits stated plainly.

The app is aimed at one person managing a personal workspace. It is not built for shared accounts, real bank connections, or financial advice.

---

## What PocketLedger does

- **Onboarding (6 steps):** display name, base currency, locale, date and number formats, first day of the week, theme, optional income estimate, optional first budget, and a choice of demo data, CSV import, or an empty workspace.
- **Dashboard:** total balance across active accounts, income, net expenses, net cash flow, savings rate, previous-period comparisons, a spending chart with daily/weekly/monthly grouping, category breakdown, budget progress, upcoming payments, goals, recent transactions, and rule-based insights.
- **Transactions:** add, edit, duplicate, delete (with undo), quick expense entry, search, filters, sortable columns, pagination (12/25/50), bulk categories, bulk delete with confirmation, CSV export, and duplicate warnings.
- **Accounts:** cash, bank, savings, credit card, wallet, and other account types with opening balances. Accounts can be archived and are protected from deletion while they have transaction history. A simulated “Connect demo bank” flow adds clearly labelled demo accounts.
- **Budgets:** monthly calendar-month limits, weekly blocks anchored to a start date, custom date ranges, per-category or overall limits, and a configurable warning threshold. Suggestions only appear when there is real previous-period spending to compare.
- **Recurring payments:** weekly, biweekly, monthly, bimonthly, quarterly, yearly, and custom-day schedules anchored to the start date, with explicit recording, pause/resume/cancel, upcoming and overdue states, and a subscription cost calculator.
- **Savings goals:** target amount, optional target date, monthly plan, a contribution ledger, required-monthly maths, projected completion date, and a milestone notification when the target is reached.
- **Financial calendar:** month and week views showing recurring bills and income, budget periods, goal dates, contributions, and personal reminders.
- **Reports:** seven report sections covering income and expenses, cash flow, categories, merchants, budgets, savings, and recurring costs, with date, account, category, and type filters.
- **Insights:** deterministic observations (budget warnings, category changes, recurring due dates, savings trends, goal progress), a month-end cash flow forecast with assumptions, and outlier detection using median and MAD.
- **Settings:** regional preferences, manual exchange rates, appearance and reduced motion, notifications, categories, categorization rules, demo scenarios, JSON backup/restore, CSV exports, clear-demo, and reset.
- **Workspace controls:** command palette, notification centre, keyboard shortcuts (`N`, `Q`, `/`, `Ctrl/⌘ K`, `?`, `Esc`), a shared reporting period, light/dark themes, and responsive desktop and mobile navigation.

---

## Technology stack

| Layer | Choice | Role in PocketLedger |
|---|---|---|
| Framework | Next.js 16.5.3 (App Router), React 19 | Routes, layouts, static prerendering, fonts |
| Language | TypeScript 5 (strict) | Domain types, unions, repository interfaces |
| Styling | Tailwind CSS v4 + CSS custom properties | Shared light/dark tokens and responsive layout |
| UI components | Radix UI via local shadcn-style components | Dialogs, menus, tabs, selects, switches, sheets |
| Icons | Lucide React | One icon set, resolved from stored icon keys |
| Animation | `tw-animate-css` and CSS transitions | Small transitions with reduced-motion support |
| Client data | Dexie 4 over IndexedDB + `useLiveQuery` | Persistent tables, indexes, transactions, live snapshots |
| UI state | Zustand | Sidebar state, shared period, open dialogs |
| Validation | Zod 4 | Runtime validation for entities, backups, and CSV rows |
| Forms | React Hook Form + `@hookform/resolvers` | Transaction forms with inline validation |
| Charts | Recharts 3 | SVG charts wrapped in an accessible frame |
| Dates | date-fns 4 | Local `YYYY-MM-DD` calendar maths |
| CSV | PapaParse 5 | Statement parsing and CSV generation |
| Feedback | Sonner | Toast messages, including undo actions |
| Search | `cmdk` | Command palette |
| Tests | Vitest 5, Testing Library, `fake-indexeddb`, Playwright 1.66 | Unit, repository, component, and browser tests |

There is no backend service, analytics SDK, or server-side secret. The deployment uses GitHub Actions and GitHub Pages.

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
│   ├── AppDataProvider + FormattersProvider (sync snapshot for children)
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

A few decisions shape the code:

- **Static shell, client data.** Every route prerenders. The `/app/*` layout wraps pages in a client `AppShell` that waits for a hydration-safe `useIsClient()` check and for the IndexedDB snapshot before rendering the workspace. Recharts and browser APIs never run during server rendering.
- **One snapshot shared through context.** `AppShell` runs one `loadAppData()` live query through `useAppData()`. `AppDataProvider` passes that snapshot to child components. Before this change, separate `useLiveQuery` consumers started as `undefined`, so dialog forms could capture empty account defaults on their first render. The Playwright tests caught that regression.
- **Repositories own writes.** Feature code calls functions in `src/lib/repositories/*` instead of opening Dexie tables directly. Each repository validates the entity with Zod, checks references and state rules, and uses a Dexie transaction when a write touches more than one table. Domain failures throw typed `DomainError`s with user-facing messages.
- **Pure calculation modules.** Balances, cash flow, budget usage, recurring schedules, goal progress, currency conversion, CSV normalisation, insights, forecasts, and anomalies live in `src/lib` as plain functions. They can be tested without React or a browser.
- **Zustand is for UI state only.** `useUIStore` holds sidebar state, the shared reporting period, and dialog visibility. Transactions and balances are not mirrored in a global store.

Full details: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

---

## Local-first data architecture

- **IndexedDB** stores accounts, categories, transactions, budgets, recurring payments, savings goals and contributions, categorization rules, notifications, exchange rates, and reminders in the `pocketledger` database (12 tables, version 1).
- **localStorage** holds only interface preferences: theme, reduced motion, and the persisted UI store (`pocketledger:ui`).
- **Atomic writes.** Operations that touch multiple tables run inside one Dexie transaction: category reassignment, JSON restore, CSV import plus notification, recording a recurring payment and advancing its schedule, goal completion plus notification, demo loading, clearing demo data, and reset.
- **Live updates.** Any repository write changes IndexedDB, which reruns the shell’s live query and refreshes the screens from the new snapshot.
- **Backups.** Settings → Data exports a versioned JSON file (`app: "pocketledger"`, `version: 1`, `exportedAt`, `data`) containing all 12 tables. Restore validates the whole file with Zod and shows a summary before replacing the tables in one transaction. Invalid files leave existing data alone.
- **Data lifecycle.** Demo scenarios replace workspace data while keeping preferences. “Clear demo data” removes records whose ids or sources identify them as demo data. “Reset application data” clears every table and starts onboarding again.

Full details: **[docs/DATA_MODEL.md](docs/DATA_MODEL.md)**.

---

## Financial calculation approach

- **Money is stored as integer minor units.** For example, ৳1,250.50 is stored as `125050`. `Transaction.amountMinor` is always positive; the transaction `type` gives it direction. Input parsing handles currency symbols, thousands separators, accounting parentheses, and both decimal conventions. Formatting uses `Intl.NumberFormat` with either South Asian (`1,20,000`) or Western (`120,000`) grouping.
- **Account balance** = opening balance + income + refunds + transfers in − expenses − transfers out. A cross-currency transfer subtracts `amountMinor` from the source and adds the user-entered `transferAmountMinor` to the destination.
- **Income and expenses:** income is the sum of `income` transactions; net expenses are gross `expense` minus `refund`; net cash flow is income minus net expenses; savings rate is net cash flow divided by income, or `null` when income is zero. Transfers are excluded from all of these totals.
- **Periods:** this month, last month, last 30 days, last 3 months, this year, all time, and custom ranges. Boundaries are inclusive `YYYY-MM-DD` dates. Comparisons use the previous calendar month for month presets and an equal-length preceding window for rolling or custom ranges. All time has no previous comparison.
- **Budgets:** eligible spending is expenses in the budget’s window and category minus refunds in that category, converted to the budget currency. Income and transfers are ignored. Status is `exceeded` above the limit, `warning` at or above the configured threshold, and `on-track` otherwise. Unconvertible transactions are excluded and counted.
- **Recurring schedules:** occurrence `n` is calculated from the original start date. A monthly bill starting on 31 January lands on 28 February (or 29 February in a leap year) and returns to 31 March afterwards. Monthly and yearly equivalents use average calendar lengths (365.25 days per year).
- **Savings goals:** progress is always derived from `savingsContributions`, never from a stored total. Required monthly uses days left divided by 30.4375; projected completion uses the planned monthly contribution. Contributions are a separate ledger and do not move account balances.
- **Currency conversion:** manual rates only. The converter tries direct and inverse pairs, and then a two-step cross through the reporting base currency. If no rate exists, the amount is left out of converted totals and reported separately instead of being added at face value.

Full formulas and edge cases: **[docs/FINANCIAL_CALCULATIONS.md](docs/FINANCIAL_CALCULATIONS.md)**.

---

## Transaction types

| Type | Effect on income/expense | Effect on account balance | Category | Notes |
|---|---|---|---|---|
| **Expense** | Adds to expenses | Decreases source account | Expense category or uncategorized | Used by budgets and category/merchant reports |
| **Income** | Adds to income | Increases account | Income category or uncategorized | Savings rate uses recorded income only |
| **Refund** | Reduces expenses in its category | Increases account | Usually the original expense category | A credit CSV row with words like “refund” or “reversal” becomes a refund |
| **Transfer** | Excluded from income, expenses, and budgets | Decreases source, increases destination | Must be empty | Same-account transfers are rejected; cross-currency transfers require the received amount |

---

## Multi-currency behaviour

- Supported currencies are **BDT, USD, EUR, GBP, INR, CAD, and AUD**. Each uses two decimal places and its own formatting symbol.
- Accounts, transactions, budgets, goals, and recurring rules each carry their own currency. The base currency is used for reporting.
- Foreign balances are converted only when a matching manual rate exists. Without a rate, each currency stays separate and the dashboard says which amounts could not be converted.
- Exchange rates are stored locally with an effective date and `source: "manual"`. Saving one direction removes the opposite pair so the table does not hold conflicting rates. No live rates are fetched.
- Budgets convert foreign transactions into the budget currency and show a count when transactions could not be converted.

---

## CSV import architecture

The import flow is a five-step wizard in `src/features/transactions/csv-import-wizard.tsx` over pure modules in `src/lib/csv/*`:

1. **Upload:** `.csv` files only, up to 2 MB and 5,000 data rows. BOM is stripped and empty files are rejected.
2. **Preview:** file details, row and column counts, delimiter, parser warnings/errors, and the first raw rows.
3. **Map columns:** target account, date format, and mappings for nine possible bank columns (Date, Description, Merchant, Amount, Debit, Credit, Category, Account, Currency). Headers are suggested automatically and every mapping can be changed.
4. **Duplicates / review:** rows are normalised and checked for invalid values and duplicates. The preview shows valid, duplicate, invalid, and planned import counts. Duplicate handling can skip them (default), let you choose individual rows, or import all valid rows. The import button runs from this step.
5. **Result:** imported, skipped, duplicate, and invalid counts, a downloadable CSV issue report, and the option to import another file.

A few details matter during normalisation:

- **Dates are never guessed.** The code tries seven explicit date formats and only recommends one when a format parses every sampled date. Ambiguous values such as `03/04/2026` block progress until the user chooses a format. Parsed dates must round-trip so impossible dates like `31/02/2026` are rejected.
- **Debit/credit and signed amounts are both supported.** Negative signed amounts become expenses and positive amounts become credits. Credit rows with refund keywords become refunds; other credits become income. A file cannot map both a signed Amount column and Debit/Credit columns.
- **Category matching does not create categories.** A mapped category name is matched against existing categories of the right direction. Unknown names leave the transaction uncategorized.
- **Duplicates are heuristic.** The fingerprint combines date, amount, direction (expense or credit), and normalised merchant/description text. It is compared against non-transfer transactions on the selected account and earlier rows in the same file. Identical legitimate purchases on the same day can be flagged, which is why “import anyway” exists.
- **Import is atomic.** `runImport` checks the account, builds transactions, validates them again with Zod, and writes the batch and success notification in one Dexie transaction. If it fails, the existing ledger is unchanged and a failure notification is recorded.

Exports generate CSV in memory: all/filtered/selected transactions with signed amounts, a monthly summary, and the import issue report.

Full details: **[docs/CSV_IMPORT.md](docs/CSV_IMPORT.md)**.

---

## Privacy and security boundaries

- **Local-first:** financial data is stored in the browser’s IndexedDB and preferences in localStorage. There is no PocketLedger account, backend, analytics, advertising, or error-reporting SDK, and the app does not fetch data over the network at runtime.
- **No encryption at rest.** IndexedDB and localStorage are not encrypted by PocketLedger. Anyone who can use the same browser profile can read the data. Clearing site data deletes the ledger unless a JSON backup was exported.
- **Simulated connections stay labelled.** “Connect demo bank” creates sample accounts from demo institutions with a Demo badge and a warning that no bank was contacted.
- **No repository secrets.** The only environment variables read in client code are optional `NEXT_PUBLIC_*` URLs for footer/documentation links. No API key or database is needed.
- **Static hosting:** the live demo is served by GitHub Pages. GitHub delivers the HTML, CSS, JavaScript, and bundled fonts and may keep standard access logs under its privacy statement. PocketLedger adds no tracking, and ledger data stays in the browser.
- **Separate origins:** IndexedDB and localStorage are origin-scoped, so the live site stores its own workspace under `https://aliahasan399.github.io`, separate from `localhost`.
- **Demo notice:** the landing page, onboarding, privacy page, and Settings → Privacy ask visitors not to enter real bank credentials, card numbers, or sensitive banking information.

Full details: **[docs/SECURITY_AND_PRIVACY.md](docs/SECURITY_AND_PRIVACY.md)**.

### Plaid integration limitations

Plaid is not integrated, and the UI does not pretend otherwise. A real Plaid flow needs a trusted server for several steps:

- creating a Link token (`/link/token/create`);
- exchanging the public token for an access token that never reaches the browser;
- storing access tokens encrypted;
- syncing transactions and handling webhooks.

Embedding Plaid secrets in browser code would expose them. `src/lib/integrations/bank-provider.ts` therefore exposes two providers:

- **`demo-institutions`** — available; creates simulated accounts and sample transactions locally.
- **`plaid-sandbox`** — disabled; its notice explains the server boundary in the connect dialog and Settings → Privacy.

A server-backed provider could implement the same interface later without changing the screens. Until then, nothing in PocketLedger represents a real bank connection.

---

## Getting started

### Prerequisites

- **Node.js 20.9 or newer** and npm. The release was built and checked on Node 26.5 and npm 11.
- A Chromium-based browser (Chrome or Edge) for the Playwright tests. The config uses the installed Chrome channel, so Playwright does not need to download a browser. Without Chrome installed, run `npx playwright install chromium` and remove `channel: "chrome"` from `playwright.config.ts`.

### Installation

```bash
git clone https://github.com/Aliahasan399/Frontend-Project-pocketLedger.git
cd Frontend-Project-pocketLedger
npm install
npm run dev
```

Open <http://localhost:3000>. Visiting `/app` on a fresh browser redirects to `/onboarding`, where you can load a demo scenario, start with a CSV import, or begin with an empty workspace.

### Environment configuration

No environment variables are required. Optional values can be placed in `.env.local`:

| Variable | Purpose | Default |
|---|---|---|
| `NEXT_PUBLIC_GITHUB_URL` | GitHub URL used by landing/footer/docs links | This repository |
| `NEXT_PUBLIC_PORTFOLIO_URL` | Personal portfolio link in the footer (hidden when empty) | empty |
| `NEXT_PUBLIC_SUPPORT_URL` | Reserved support link | empty |

All data stays local. Neither development nor production needs an API key, database, or server secret.

---

## Available scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the Next.js dev server (Turbopack) |
| `npm run build` | Create the normal production build |
| `GITHUB_PAGES=true npm run build` | Create the static GitHub Pages export in `out/` (in PowerShell set `$env:GITHUB_PAGES='true'` first) |
| `npm run start` | Serve the normal production build |
| `npm run lint` | Run ESLint (`eslint`) |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm run test` | Run Vitest once |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:e2e` | Run Playwright against `next start` on port 3100 (requires `npm run build`) |
| `node scripts/capture-screenshots.mjs` | Recapture `docs/screenshots/` against a server on port 3100 (or `BASE_URL`) |

---

## Testing

```bash
npx next typegen          # generate Next.js route types on a clean checkout
npx tsc --noEmit          # TypeScript
npx eslint src            # ESLint
npx vitest run            # 174 tests / 12 files
npm run build             # production build
npx playwright test       # 17 end-to-end tests / 6 spec files (needs a prior build)
```

Results recorded for the release on 18 December 2026:

- **TypeScript:** passed with no errors.
- **ESLint:** passed with 0 errors and 0 warnings.
- **Vitest:** **174 / 174** tests passed across 12 files. Coverage includes money formatting/parsing, date periods, balances and currency conversion, cash-flow summaries, series buckets, budgets, recurring schedules, goals, categorization rules, CSV parsing/mapping/normalisation/duplicates/export, demo data integrity, Dexie repositories and backups against `fake-indexeddb`, insights/forecast/anomalies, transaction form schema, and shared UI components.
- **Playwright:** **17 / 17** tests passed against the production build in headless Chrome at 1440×900 and 390×844. Flows cover onboarding (demo and empty), transaction CRUD with undo, quick expense, dashboard totals, transfer neutrality, budget thresholds, recurring payment recording, savings goal completion, CSV import and duplicate review, JSON backup/restore, command palette, shortcuts, theme persistence, notifications, every route without horizontal overflow, and mobile navigation.
- **Production build:** all 15 routes (14 pages plus `_not-found`) prerendered successfully.
- **GitHub Pages export:** `GITHUB_PAGES=true npm run build` produced all 14 page routes, `404.html`, `.nojekyll`, favicon, base-path-prefixed assets, and router prefetch payloads in `out/`. The export passed **72 / 72** checks against a local static server at `/Frontend-Project-pocketLedger/`, and the deployed site passed **72 / 72** live browser checks.
- **CI/CD:** `.github/workflows/deploy.yml` runs route type generation, TypeScript, ESLint, Vitest, the Pages static export, output checks, upload, and deploy on pushes to `main`.

Unit, repository, and component tests live next to their subject (`src/**/__tests__/*.test.ts[x]`); browser tests live in `tests/e2e/`. More detail: **[docs/TESTING.md](docs/TESTING.md)**.

---

## Production build

```bash
npm run build
npm run start        # serves on http://localhost:3000
```

`next start` only serves the prerendered pages; persistence and calculations still happen in the browser. Local builds keep root-relative URLs and do not use the GitHub Pages base path.

---

## Deployment (GitHub Pages)

**Live site:** <https://aliahasan399.github.io/Frontend-Project-pocketLedger/> — HTTPS enforced, publishing source set to **GitHub Actions**.

The project uses a conditional static export in `next.config.ts`. Setting `GITHUB_PAGES=true` enables:

- `output: "export"`
- `basePath: "/Frontend-Project-pocketLedger"`
- `trailingSlash: true`
- `images: { unoptimized: true }`

The build writes to `out/`. `public/.nojekyll` is included in the Pages artifact so GitHub serves `_next` assets directly. Every route becomes `out/<route>/index.html`, unknown paths use the prerendered `404.html`, and `next/link` plus Next’s asset URLs receive the base path. Local `npm run dev`, `npm run build`, and `npm run start` leave the flag off and keep root-relative URLs.

`.github/workflows/deploy.yml` runs on pushes to `main` and on manual `workflow_dispatch`:

- **Build job:** installs with `npm ci`, generates route types with `next typegen`, runs `tsc --noEmit`, `eslint src`, and `vitest run`, configures Pages, builds the export, checks the exported files, base path, and prefetch payloads, then uploads the artifact with `actions/upload-pages-artifact@v5`.
- **Deploy job:** runs in the `github-pages` environment and deploys with `actions/deploy-pages@v5`. It holds `pages: write` and `id-token: write`; the rest of the workflow only has read access. Concurrency group `github-pages` queues newer deployments instead of cancelling an active one. No secrets are stored in the repository.

GitHub Pages is static hosting. It cannot run SSR, ISR, API routes, or image optimisation, and PocketLedger does not need those features because all data and logic live in the browser. Each visitor gets a local workspace tied to the production origin and browser profile; nothing is shared or synced between devices. GitHub may keep standard access logs as the host.

To build the Pages version locally, run `GITHUB_PAGES=true npm run build` on a POSIX shell or `$env:GITHUB_PAGES='true'; npm run build` in PowerShell, then serve `out/` under `/Frontend-Project-pocketLedger/`. The deploy workflow builds on `ubuntu-latest` and validates the output before uploading it.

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

The interface uses a warm ledger-paper palette with evergreen/navy ink in light mode and a dark pine palette with a mint primary in dark mode. `Instrument Serif` is used for display headlines, with `Geist` for UI text and `Geist Mono` for small labels. Monetary values use tabular numerals.

Colours, radii, chart colours, and status roles are CSS custom properties in `src/app/globals.css`, consumed through Tailwind v4’s `@theme inline`. Some user-selectable category colours are stored as data rather than design tokens. Status pills include text and icons so colour is not the only signal.

Accessibility choices in the code include:

- semantic landmarks, a skip link, labelled form fields with inline errors, and visible `focus-visible` rings;
- Radix dialogs, menus, tabs, and sheets with keyboard and focus handling;
- keyboard shortcuts that ignore inputs, textareas, selects, and content-editable elements;
- chart figures with captions, textual summaries, empty states, and screen-reader data tables wrapped in an `sr-only` `<div>` so they cannot widen the page;
- `prefers-reduced-motion` handling plus an in-app reduced-motion preference.

There has not been a manual screen-reader or third-party accessibility audit, so I do not claim WCAG certification.

---

## Known limitations

- **Single browser, single workspace.** No accounts, cloud sync, or multi-device storage. Clearing browser data removes the ledger unless you exported a JSON backup.
- **No encryption at rest.** IndexedDB and localStorage are readable by anyone with access to the browser profile. There is no passcode lock or encryption.
- **No real bank connectivity.** Plaid is disabled and demo institutions are simulated. Real integration would need server-side token handling.
- **Manual exchange rates only.** No live feed or rate history; one rate per currency pair is stored. Cross-currency transfers ask for the received amount manually.
- **CSV limits.** One file at a time, `.csv` only, up to 2 MB and 5,000 rows. XLSX, OFX, and QIF are unsupported. The Account column is a note; all rows import into one chosen account. Duplicate detection is heuristic and refund detection is keyword-based.
- **Budget semantics.** No rollover or carry-forward. Monthly budgets follow calendar months; the default warning threshold is 80% and can be changed per budget.
- **Recurring payments never auto-post.** Overdue and reminder states update when the app is opened. Browser notifications only work while a tab is open after opt-in; there is no service worker or push server.
- **Deterministic insights and forecast.** They use fixed thresholds, average day counts, and a simple variable-spend average. They are planning aids, not financial advice.
- **Goal contributions are not account transfers.** Record a transfer separately if account balances should change. Goal currency locks after the first contribution.
- **Timezone preference is stored but not applied.** Date calculations use local calendar dates in the browser’s timezone.
- **Performance scope.** The snapshot loads all tables into memory and the transaction table is paginated, not virtualised. It is comfortable for personal ledgers up to the import cap, not millions of rows.
- **Static hosting only.** GitHub Pages has no Node runtime, so SSR, API routes, ISR, and runtime image optimisation are unavailable. CI runs type generation, TypeScript, ESLint, Vitest, the static export, and deployment, but Playwright remains a local check that uses installed Chrome.
- **Separate production origin.** The live site stores data under `https://aliahasan399.github.io`, separate from `localhost`. Nothing syncs across browsers or devices, and GitHub may keep standard access logs.
- **Browser coverage.** Playwright runs only in installed Chrome, using desktop and Chromium mobile emulation. Firefox and WebKit are not configured.
- **No license file yet.** Add one before redistributing the code.

---

## Roadmap

- A server-side Plaid Sandbox provider with Link-token, token-exchange, and webhook routes, plus encrypted access-token storage.
- Optional passphrase-encrypted local vault with auto-lock.
- Live FX rates with timestamps and history, and automatic conversion for cross-currency transfers.
- Budget rollovers, templates, and custom recurring budget anchors.
- Opt-in automatic posting for recurring payments, and service-worker/push reminders.
- CSV support for XLSX/OFX/QIF, multi-account mapping, saved mapping profiles, batch undo, and Web Worker parsing.
- Goals linked to account transfers, split expenses, and local receipt attachments.
- Shared household mode, which would require a sync backend or CRDT layer.
- Virtualised tables and persisted report filters for larger datasets.
- Playwright in CI, axe-core checks, Firefox/WebKit projects, real-device mobile passes, and visual-regression snapshots.
- Interface localisation, including Bengali UI strings. Formats are already locale-driven.

---

## Documentation index

| Document | What it covers |
|---|---|
| [README.md](README.md) | This overview |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Routes, shell, feature organisation, data flow, state, repositories, integration boundaries, static export and GitHub Pages deployment |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | All 12 IndexedDB tables, entities, relationships, Zod validation, versioning, data lifecycle |
| [docs/FINANCIAL_CALCULATIONS.md](docs/FINANCIAL_CALCULATIONS.md) | Minor units, balances, cash flow, transfers, refunds, budgets, goals, recurring maths, FX, date windows, edge cases |
| [docs/CSV_IMPORT.md](docs/CSV_IMPORT.md) | Wizard, validation, mapping, date detection, debit/credit, duplicates, atomic import, error reports, exports |
| [docs/SECURITY_AND_PRIVACY.md](docs/SECURITY_AND_PRIVACY.md) | Local-first model, storage limits, no encryption claim, simulated vs real banking, export/deletion, GitHub Pages hosting privacy |
| [docs/TESTING.md](docs/TESTING.md) | Unit, repository, component and Playwright strategy, CI, static export and live verification, commands, verified results, browser coverage, limits |
| [docs/CASE_STUDY.md](docs/CASE_STUDY.md) | Longer case study: problem, design, architecture, challenges, decisions, limitations, next steps |

---

## Regenerating screenshots

```bash
npm run build
npm run start -- -p 3100     # in one terminal
node scripts/capture-screenshots.mjs   # in another; uses installed Chrome via Playwright
```

The script visits the landing page, onboarding, the seeded demo workspace in light and dark themes, the main pages, the CSV import preview, the command palette, and four mobile screens, and writes PNGs to `docs/screenshots/`.

---

## A note on scope

PocketLedger is a frontend engineering portfolio project, not a regulated financial product. All demo data is fictional. No real bank is connected, no live exchange rates are used, and no AI service analyses transactions. Where something is simulated or limited, it is documented here and in the in-app interface rather than left implied.
