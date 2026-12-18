# PocketLedger — Engineering Case Study

**Take control of your money. One clear decision at a time.**

PocketLedger is a local-first personal finance workspace built as a portfolio-grade frontend engineering project. This case study explains the problem it addresses, how it was designed and engineered, the hardest problems solved, the evidence behind the claims, and what remains open.

| | |
|---|---|
| **Product** | Personal finance, expense tracking, budgeting, recurring bills, savings goals, reporting, and explainable insights |
| **Stack** | Next.js 16 (App Router), React 19, strict TypeScript, Tailwind CSS v4, Dexie (IndexedDB), Zod, Recharts, React Hook Form, Zustand |
| **Architecture** | Frontend-only, local-first; 12-table IndexedDB database; pure calculation engine; repository layer |
| **Verification** | TypeScript, ESLint, 174 Vitest tests across 12 files, 17 Playwright end-to-end tests, production build; 23 real screenshots in `docs/screenshots/` |
| **Repository** | https://github.com/Aliahasan399/Frontend-Project-pocketLedger |

![PocketLedger landing page](../docs/screenshots/landing-page.png)

## 1. Product overview

PocketLedger gives one person a clear view of their money without asking for a bank login or an account:

- **Sign up never happens.** The first visit runs a six-step onboarding wizard (name, currency/regional formats, theme, optional income estimate, optional first budget, data source) and then opens the dashboard.
- **Four ways to start:** three demo scenarios (salaried employee, university student, freelancer with irregular BDT/USD income, household), a bank CSV import wizard, or an empty workspace with editable default categories and starter categorization rules.
- **A working ledger, not a mock-up:** real CRUD for transactions, accounts, categories, budgets, recurring payments, savings goals and contributions, rules, exchange rates, and reminders — persisted in the browser and reflected everywhere immediately.
- **Explainable intelligence:** rule-based category suggestions, deterministic insights with their formulas, a month-end forecast with stated assumptions, and statistical anomaly detection that refuses to judge categories with too little history.
- **Honesty as a feature:** demo bank connections are labelled simulations, exchange rates are manual, the data is not encrypted at rest, and the Plaid boundary is documented rather than faked.

| Dashboard (light) | Dashboard (dark) |
|---|---|
| ![Dashboard light](../docs/screenshots/dashboard-light.png) | ![Dashboard dark](../docs/screenshots/dashboard-dark.png) |

## 2. Problem identification

Personal finance tools often fail in one of two ways: they are either shallow budgeting spreadsheets that cannot explain their numbers, or data-hungry apps that demand bank credentials before delivering value. The daily problems are concrete:

- small purchases go unrecorded, so the balance feels like a mystery;
- money is spread across cash, bank accounts, cards, and digital wallets;
- budgets are set once and never checked until the month is over;
- subscriptions renew quietly and bills arrive as surprises;
- bank statements are long files that nobody wants to clean by hand;
- “insights” are often opaque, generic, or invented.

PocketLedger treats these as **ledger, calculation, and trust** problems:

1. Model money precisely (integer minor units, explicit transaction types) so totals are consistent across every screen.
2. Centralise every formula in pure functions with tests and surface the formula in the interface.
3. Make imports reviewable before anything is written.
4. Keep data local and state the real limits plainly.

## 3. Design approach

The visual direction is **premium editorial fintech** — calm, typographic, and deliberately not a generic gradient dashboard.

- **Identity:** warm ledger-paper neutral background with deep evergreen ink in the light theme; deep pine charcoal with a mint primary in the dark theme. Both themes were designed together from one set of CSS custom-property tokens in `src/app/globals.css`.
- **Typography:** `Instrument Serif` (display) is reserved for landing headlines and editorial moments; `Geist` (UI) and `Geist Mono` (code/labels) handle the workspace. Monetary values use tabular lining numerals.
- **Hierarchy over decoration:** the dashboard leads with four summary cards (total balance emphasised in primary), then a large spending chart with a category breakdown, then operational cards (budgets, upcoming payments, goals), then recent activity and insights. Cards are quiet surfaces with subtle rings; colour is reserved for meaning (positive, warning, exceeded, categories).
- **Status is never colour-only:** pills carry text and icons; category markers pair colour with name and icon.
- **Motion:** only functional transitions (dialog zoom/fade, sidebar width, progress bars, accordion rotation), with `prefers-reduced-motion` and an in-app reduced-motion switch.
- **Responsive by design:** desktop uses a collapsible sidebar; mobile uses a compact header, bottom navigation for the four primary destinations, a More sheet for the rest, a drawer for full navigation, a horizontal quick-action rail, card lists instead of tables, and compact chart controls. Every route is checked at 390×844 for horizontal overflow in the automated suite.

| Mobile dashboard | Mobile reports |
|---|---|
| ![Mobile dashboard](../docs/screenshots/mobile-dashboard.png) | ![Mobile reports](../docs/screenshots/mobile-reports.png) |

## 4. Technical architecture

```text
Next.js App Router (static prerender for every route)
│
├── Marketing & docs routes (server components): /  /docs  /privacy
├── /onboarding (client wizard)
└── /app/* → AppShell (client)
      ├─ useAppData(): one Dexie liveQuery snapshot of 12 tables
      ├─ AppDataProvider + FormattersProvider → synchronous snapshot for children
      ├─ global dialogs (command palette, notifications, transaction form, quick expense)
      └─ theme/motion sync, shortcuts, one-per-session alert generation
│
├── Feature views (src/features/*) — composition & local UI state
├── Repositories (src/lib/repositories) — Zod validation + Dexie transactions
└── Pure engine (src/lib/calculations, insights, csv, notifications)
```

Key structural choices:

- **Static shell, client data.** Pages prerender; the client shell shows a skeleton until IndexedDB resolves. The database is never touched during server rendering, and Recharts only mounts in the browser.
- **Context-provided snapshot.** After finding that each `useLiveQuery` consumer starts with `undefined` (causing dialog forms to capture empty defaults on first render), the shell was made the single owner of the snapshot and shares it synchronously through `AppDataProvider`. E2E tests that fill the transaction dialog caught this regression.
- **Repositories enforce invariants.** UI code never opens tables directly. Validation, reference checks, and multi-table writes live in repositories with typed `DomainError` codes and user-safe messages.
- **Feature-oriented folders** keep each screen's dialogs, schemas, and helpers next to the view; shared primitives live in `components/shared` and `components/ui`.
- **Zustand only for UI state.** Sidebar, shared reporting period, and open dialogs are UI state; no financial collection is mirrored in a global store.

Full details: [ARCHITECTURE.md](ARCHITECTURE.md).

## 5. Important engineering challenges

### Challenge 1 — Keeping money exact and formulas singular

Floating-point money and duplicated formulas are the most common sources of wrong finance apps. PocketLedger stores every amount as an integer in minor units (paisa/cents) and keeps direction separate from magnitude. All totals come from a handful of pure functions: `calculateAccountBalance`, `summarizeCashFlow`, `categoryBreakdown`, `buildSeries`, `calculateBudgetProgress`, `calculateGoalProgress`, and the anchored recurring schedule functions. Views never compute balances inline; they call these functions and test them directly.

A subtle example: **refunds reduce expenses rather than adding income**, and they reduce the category they were filed under. **Transfers are excluded from income, expenses, budgets, and savings rate** but still move account balances — including cross-currency transfers, where the destination receives a user-entered amount. These rules are stated in the docs, the UI, and enforced by tests.

### Challenge 2 — Recurring schedules that never drift

Naively adding “one month” to a clamped date drifts: 31 January → 28 February → 28 March → 28 April. PocketLedger computes the *n*-th occurrence from the original `startDate` (`addMonths(anchor, n)`), so schedules return to the 31st after February and respect leap years. Recording a payment settles through `max(paymentDate, nextDueDate)` so early and late payments both leave the schedule in the right place; double-recording the same date is refused; deleting a schedule detaches recorded history instead of orphaning or deleting it.

### Challenge 3 — CSV import that refuses to guess

Bank exports vary widely: quoted fields with commas, currency symbols inside numbers, debit/credit columns or one signed amount, several date formats, and ambiguous dates like `03/04/2026`. The importer:

- detects candidate date formats by requiring a format to parse **all** samples; when more than one fits, it blocks progress and asks the user to choose (never silently guessing);
- validates parsed dates by round-trip so `31/02/2026` is rejected;
- treats credit rows mentioning refund/reversal/cashback as refunds that reduce spending;
- fingerprints rows by date, amount, direction, and normalised wording to flag duplicates against the existing account and earlier rows in the file, offering **skip / choose each / import all**;
- validates every transaction again with Zod and writes them plus a completion notification inside **one Dexie transaction**, with a downloadable CSV error report for invalid and skipped rows.

### Challenge 4 — Data integrity across linked tables

IndexedDB has no foreign keys. Integrity is handled in repositories:

- deleting an account with history is refused, with a suggestion to archive;
- deleting a used category requires a same-type replacement and atomically moves transactions, budgets, recurring payments, and rules in one Dexie transaction;
- deleting a goal cascades to its contributions;
- reaching a goal target flips its status and writes exactly one milestone notification (deduplicated);
- restoring a backup validates the whole file with Zod first, shows a summary, then atomically replaces all 12 tables, so a failed write rolls back and leaves existing data untouched.

### Challenge 5 — Client-only persistence without SSR pitfalls

IndexedDB, `window`, and Recharts cannot run during Next.js server rendering. The app avoids hydration mismatches and SSR crashes by:

- gating the workspace behind a `useSyncExternalStore`-based `useIsClient()` hook (no setState-in-effect cascades);
- loading the snapshot inside Dexie's `useLiveQuery` only after mount;
- keeping the pre-hydration theme script separate and localStorage-only;
- using no-op storage for Zustand persistence on the server;
- wrapping `useSearchParams` views in Suspense.

### Challenge 6 — Accessibility of charts

Charts are visual by nature. `ChartFrame` gives every chart a caption, a description, an explicit empty state driven by the data, a `role="img"` label summarising key values, and a screen-reader-only data table of the plotted series. A mobile overflow test caught an unexpected bug: an `sr-only` class on a `<table>` does not constrain the table's layout width in Chrome and widened the Reports page by 88 px; wrapping the table in an `sr-only` `<div>` fixed it.

## 6. Financial calculation design

| Concern | Design |
|---|---|
| Money representation | Integer minor units; `MINOR_UNIT = 100`; positive magnitudes with direction from `type` |
| Account balance | Opening + income + refunds + transfers in − expenses − transfers out |
| Cash flow | Income; net expenses (gross − refunds); net = income − expenses; savings rate = net ÷ income × 100 (null when no income) |
| Periods | Seven presets + custom, inclusive calendar boundaries, equal-length or previous-calendar previous windows |
| Budgets | Calendar-month / anchored 7-day / custom windows; eligible = matching category expenses − refunds; statuses from threshold and > 100 %; zero-spending and zero-limit guards |
| Goals | Derived from contribution ledger only; required monthly from days left ÷ 30.4375; projected completion from monthly plan; completion and reopening transitions in the repository |
| Recurring | Anchored occurrence maths; 365.25-day average year for monthly/yearly equivalents; explicit recording with duplicate guard |
| Currencies | Manual rates only; direct, inverse, and base-cross conversion; unconvertible amounts reported separately, never added at face value |
| Insights | Deterministic thresholds; every insight includes a `reason` with figures and a link to the source data |
| Forecast | Actuals to date + scheduled recurring occurrences + average non-recurring daily spend × remaining days, with assumptions listed |
| Anomalies | Category baseline ≥ 6 earlier expenses (180-day lookback); threshold = max(2.5 × median, median + 3 × 1.4826 × MAD) |

Edge cases — zero income, negative cash flow, refunds exceeding spending, leap years, month ends, missing categories, unconvertible currencies, zero limits, invalid goal dates, oversized values, invalid backups — are enumerated with expected behaviour in [FINANCIAL_CALCULATIONS.md](FINANCIAL_CALCULATIONS.md).

## 7. CSV import implementation

| Concern | Implementation |
|---|---|
| Parsing | PapaParse with header mapping, greedy blank-line skipping, header trimming, automatic delimiter detection, collected warnings/errors |
| File rules | `.csv` only, 2 MB / 5,000 rows max, non-empty, BOM stripped |
| Mapping | Nine targets with ordered heuristics; each header used once; conflicts validated (signed amount vs debit/credit) |
| Dates | Seven explicit formats; strict parsing with round-trip validation; candidate detection requires parsing every sample; ambiguity forces a user choice |
| Normalisation | Signed or debit/credit amounts; currency symbols, thousands separators, accounting parentheses; credit refund keywords; existing-category name matching without auto-creating categories |
| Duplicates | Fingerprint of date, amount, direction, normalised wording; compared against the target account and earlier rows; skip / review / import-all |
| Persistence | `runImport` in one Dexie transaction with Zod validation and success/failure notifications; no partial writes |
| Reporting | Result counts, invalid-row list, downloadable CSV error report with raw columns |

| CSV import preview | Transactions ledger |
|---|---|
| ![CSV import wizard](../docs/screenshots/csv-import.png) | ![Transactions page](../docs/screenshots/transactions.png) |

More: [CSV_IMPORT.md](CSV_IMPORT.md).

## 8. Data persistence

- **Dexie over IndexedDB**, database `pocketledger`, version 1, with 12 tables and indexes on the query paths (dates, types, category/account ids, statuses, due dates, priority, dedupe keys, multi-entry tags).
- **Snapshots, not stores:** `loadAppData()` reads all tables once per change; every derived value is computed from that snapshot.
- **Atomic multi-table operations** for category reassignment, goal completion notifications, recurring payment recording, CSV import, backup restore, demo scenario loading, clearing, and resetting.
- **Backups:** versioned JSON envelope (`app: "pocketledger"`, `version: 1`, `exportedAt`, `data`) validated with Zod before restore; a summary dialog describes counts before replacing anything.
- **Lifecycle:** demo scenario loading replaces workspace data while preserving preferences; “Clear demo data” removes only demo-tagged records; “Reset application data” clears every table and returns to onboarding.
- **No server.** Local-first storage is accurate about its limits: not encrypted at rest, tied to a browser profile and origin, and removable by clearing site data.

More: [DATA_MODEL.md](DATA_MODEL.md) and [SECURITY_AND_PRIVACY.md](SECURITY_AND_PRIVACY.md).

## 9. Testing strategy

| Layer | What it proves | Files / tests |
|---|---|---|
| Pure unit tests | Financial maths, schedule edge cases, CSV normalisation and duplicates, formatting, periods, demo-data integrity, insights/forecast/anomalies, form schema | 10 files |
| Repository tests (`fake-indexeddb`) | Referential rules, atomic multi-table writes, undo, duplicate guards, backup round-trips, demo lifecycle | 1 file, 17 tests |
| Component tests (Testing Library, jsdom) | Formatted money, progress semantics, colour and theme controls, walkthrough tabs | 1 file |
| End-to-end (Playwright, Chrome) | Onboarding (demo + empty), transaction CRUD + undo + duplicate warning, quick expense, dashboard totals, transfer neutrality, budget thresholds, recurring lifecycle, goal completion, CSV wizard including duplicate review and error report, JSON backup/restore, shortcuts, themes, notifications, all routes at desktop and mobile with overflow checks | 6 spec files, 17 tests |

Verified totals at release: **174 Vitest tests passed** across 12 files and **17 Playwright tests passed**; TypeScript, ESLint, and `next build` pass. Bugs found and fixed through testing included: an unindexed `savingsGoals.createdAt` query crashing the workspace, dialog forms capturing empty account defaults, `?new=1` reopening dialogs after refresh, a chart accessibility table widening mobile pages, and a stale toast appearing in dashboard screenshots.

More: [TESTING.md](TESTING.md).

## 10. Engineering decisions

| Decision | Rationale | Trade-off accepted |
|---|---|---|
| IndexedDB via Dexie rather than localStorage/JSON blob | Typed tables, indexes, real transactions, live queries | More moving parts than a single JSON file; migrations needed as schema grows |
| Pure calculation modules without React or Dexie | Direct testing, reused by dashboard, reports, insights, CSV, seed | Some glue code to assemble snapshots |
| Integer minor units | Eliminates float drift in sums, conversions, and equivalents | Parser/formatter code needed; only two-decimal currencies supported |
| Manual exchange rates only | Never invent or fetch rates; explicit user control | Extra setup for foreign balances; no historical rates |
| Demo provider + disabled Plaid | Honest boundary; real bank access needs server secrets | No real bank sync in this portfolio version |
| No auto-posted recurring payments | Prevents surprise duplicate transactions and keeps the ledger trustworthy | One click per payment (Record / Mark paid) |
| Single workspace snapshot via Dexie liveQuery | Simple, consistent reactivity for personal-scale data | Whole-table reads; not designed for millions of rows |
| Next.js App Router with client shell | Static prerender for fast first paint plus a rich client workspace | Slightly larger client bundle than a pure SPA page |
| Static export to GitHub Pages via GitHub Actions | Zero-cost public hosting with no server runtime, API routes, or secrets to manage | No SSR/API capability on the host; the static host must serve the unchanged JavaScript |
| Radix/shadcn primitives and one icon family | Accessible behaviour with consistent styling | Some generated primitive code to maintain |
| Custom `ChartFrame` wrapper | Accessible summaries and empty states for every chart | A little boilerplate per chart |

## 11. Current limitations

- **Local-only, unencrypted storage** tied to one browser profile and origin; no sync, accounts, or passcode lock.
- **No real bank connections or live exchange rates**; demo institutions are simulated and rates are manual.
- **CSV limits:** `.csv` only, one file and one destination account at a time, ≤ 2 MB / 5,000 rows, keyword-based refunds, heuristic duplicate detection.
- **Recurring reminders** are in-app; browser notifications work only while a tab is open after explicit opt-in (no service worker/push server).
- **Forecast and insights are heuristics**, not financial advice; goal contributions are a separate ledger from account transfers.
- **Stored timezone preference is not applied** to date calculations (local calendar dates are used).
- **No automated accessibility audit and Playwright is not in CI**; GitHub Actions runs type generation, TypeScript, ESLint, Vitest, the static export, and deployment; browser coverage is Chrome only; no visual-regression baseline.
- **No license file** yet.

## 12. Future improvements

1. Server-backed Plaid Sandbox integration with secure Link-token, exchange, token-storage, and webhook routes — replacing the disabled provider behind the existing interface.
2. Optional passphrase-encrypted local vault and auto-lock.
3. Live FX provider with timestamped rates, history, and automatic cross-currency transfer conversion.
4. Budget rollovers/templates, automatic recurring posting opt-in, service-worker reminders.
5. CSV expansion: XLSX/OFX/QIF, multi-account mapping, saved mapping profiles, import-batch undo, Web Worker parsing.
6. Goal contributions optionally linked to account transfers; split expenses; local receipt attachments.
7. Shared household mode (requires sync backend/CRDT).
8. Virtualised tables and persisted report filters for very large ledgers.
9. Extend the GitHub Actions pipeline to run Playwright, axe-core accessibility checks, and visual snapshots across Chrome/Firefox/WebKit.
10. Interface localisation (including Bengali UI strings).

## 13. Results (verified, not estimated)

- Working application across 15 routes (14 pages + 404), statically prerendered, with light/dark themes and responsive layouts at 320–1920 px targets (verified at 1440×900 and 390×844 in automated tests).
- **174 unit, repository, and component tests** passing across 12 files; **17 end-to-end flows** passing in headless Chrome; TypeScript, ESLint, and production build passing.
- **23 genuine screenshots** captured from the production build in `docs/screenshots/`.
- Publicly deployed as a static export on GitHub Pages at <https://aliahasan399.github.io/Frontend-Project-pocketLedger/> via GitHub Actions; live verification passed 72/72 browser checks at 1440×900 and 390×844, including all routes, reloads, IndexedDB persistence, and zero console or unexpected network errors.
- No performance scores, user counts, testimonials, or business results are claimed; none were measured.

---

*PocketLedger is a portfolio project. All demo data is fictional, no real bank is connected, and no AI service analyses transactions.*
