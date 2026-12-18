# Architecture

This document describes how PocketLedger is structured and how data moves through it. It reflects the shipped code, not a planned design.

## 1. Application architecture at a glance

PocketLedger is a Next.js 16 App Router application whose pages are statically prerendered while all financial data lives in the browser. The production site is a static export hosted on GitHub Pages.

| Layer | Location | Responsibility |
|---|---|---|
| Routes & layouts | `src/app/**` | URL structure, metadata, static shells, error boundary |
| Client shell | `src/components/layout/*` | Navigation chrome, dialogs host, theme sync, shortcuts, workspace snapshot provider |
| Feature views | `src/features/**` | Screen composition and interactions per domain |
| Shared UI | `src/components/{shared,charts,ui,theme}` | Reusable primitives, accessible chart frame, shadcn/Radix UI kit |
| Hooks | `src/hooks/*` | Workspace snapshot, formatters, hydration gate, URL `?new` cleanup |
| UI state | `src/stores/ui-store.ts` | Sidebar, dialogs, command palette, shared reporting period |
| Domain types | `src/types/domain.ts`, `src/types/ui.ts` | Entity and enum types |
| Database | `src/lib/db/*` | Dexie schema, defaults, Zod schemas, snapshot loader |
| Repositories | `src/lib/repositories/*` | Validated reads/writes, multi-table transactions, domain errors |
| Pure engine | `src/lib/calculations/*`, `src/lib/insights/*`, `src/lib/notifications/*` | Financial maths, insights, forecast, anomaly detection, alert generation |
| CSV | `src/lib/csv/*` | Parsing, header mapping, normalisation, duplicates, export, atomic import |
| Integrations | `src/lib/integrations/bank-provider.ts` | Simulated demo institutions and the disabled Plaid provider description |
| Demo data | `src/lib/seed/*` | Deterministic demo datasets and loaders |
| Utilities | `src/lib/formatting/*`, `src/lib/dates/periods.ts`, `src/lib/theme.ts`, `src/lib/errors.ts`, `src/lib/icons.ts`, `src/lib/utils.ts` | Formatting, periods, theme DOM helpers, error types, icons, generic helpers |

The rule of dependency direction is simple: **UI → repositories (or pure functions) → Dexie**. Pure modules never import React or Dexie; repositories never import React.

## 2. Routes and Next.js structure

```text
src/app/
├── layout.tsx               Root layout: Geist + Geist Mono + Instrument Serif, ThemeScript, Sonner Toaster
├── globals.css              Tailwind v4 import, tokens (light/dark), utilities, reduced-motion rules
├── page.tsx                 Public landing page (server component)
├── not-found.tsx            404 page (server component)
├── docs/page.tsx            Documentation hub (server component)
├── privacy/page.tsx         Privacy explainer (server component)
├── onboarding/page.tsx      First-run wizard (client component)
└── app/
    ├── layout.tsx           Wraps children in <AppShell /> (client)
    ├── error.tsx            Route-level error boundary with retry
    ├── page.tsx             Dashboard
    ├── transactions/page.tsx
    ├── budgets/page.tsx
    ├── accounts/page.tsx
    ├── recurring/page.tsx
    ├── goals/page.tsx
    ├── reports/page.tsx
    ├── calendar/page.tsx
    ├── insights/page.tsx
    └── settings/page.tsx
```

- Every route is prerendered as static content (verified by `next build`). Dynamic behaviour is client-side only.
- Pages that read URL query parameters (`transactions`, `accounts`, `budgets`, `recurring`, `goals`, `settings`) wrap their client view in `<Suspense>` to satisfy Next.js's `useSearchParams` prerender requirement.
- Metadata uses static `metadata` exports. `/app` routes are marked `robots: noindex`.
- `next.config.ts` keeps Turbopack's Tailwind CSS loader rule; the initial template's `cacheComponents` / `partialPrefetching` flags were removed so client-state pages can prerender without experimental caching semantics.

### Client shell and hydration gate

`src/components/layout/app-shell.tsx` is the only place that opens the database for the workspace:

1. `useIsClient()` uses `useSyncExternalStore` (no effect, no cascading render) to render a skeleton during SSR/first hydration.
2. `useAppData()` runs one Dexie `useLiveQuery(() => loadAppData())`. Until it resolves, the shell keeps showing the skeleton — IndexedDB is never accessed on the server.
3. If preferences exist and `onboardingCompleted` is false, the shell redirects to `/onboarding`.
4. Once data exists, the shell renders `<FormattersProvider>` → `<AppDataProvider value={data}>` → `<TooltipProvider>` and the workspace chrome.
5. Side effects in the shell:
   - applies `preferences.theme` (`applyTheme`) and follows OS changes while theme is `system` (`watchSystemTheme`);
   - applies `preferences.reducedMotion` (`applyReducedMotion`);
   - generates in-app alerts once per session from budgets, recurring schedules, and goals (`buildGeneratedNotifications` → `addNotifications`, deduplicated);
   - installs global keyboard shortcuts;
   - resets scroll position on route change.

Because the shell returns the skeleton until `data` is loaded, charts (Recharts) only mount in the browser and pages never need per-widget SSR guards.

## 3. Feature organisation

Each domain owns its screen(s) and dialogs under `src/features/<domain>/`:

| Feature | Files | Notes |
|---|---|---|
| `dashboard` | `dashboard-view.tsx` | Summary cards, chart, categories, budgets, upcoming, goals, insights; exports `InsightRow` |
| `transactions` | `transactions-view.tsx`, `transaction-dialog.tsx`, `transaction-form.tsx`, `transaction-form-schema.ts`, `quick-expense-dialog.tsx`, `csv-import-wizard.tsx` | Largest feature; form schema is built per render because transfer validation depends on selected accounts |
| `accounts` | `accounts-view.tsx` | Cards, activity drawer, account dialog, demo-bank dialog |
| `budgets` | `budgets-view.tsx` | Progress cards, suggestions, budget dialog |
| `recurring` | `recurring-view.tsx` | Schedules list, subscription calculator, recurring dialog |
| `goals` | `goals-view.tsx` | Goal cards with contribution history, goal dialog, contribution dialog |
| `calendar` | `calendar-view.tsx` | Month/week views, event builder from recurring projections, budgets, goals and reminders, reminder dialog |
| `reports` | `reports-view.tsx` | Seven report cards with own filters |
| `insights` | `insights-view.tsx` | Insights list, forecast, anomaly check |
| `settings` | `settings-view.tsx`, `categories-settings.tsx`, `data-settings.tsx` | Tabbed panels; category/rule forms |
| `onboarding` | `onboarding-wizard.tsx` | Six steps; finishes with demo/empty workspace + optional first budget |
| `landing` | `landing-nav.tsx`, `dashboard-preview.tsx`, `product-walkthrough.tsx` | Client nav & tabbed walkthrough over server-rendered sections and a static product preview |

Views that accept `?new=1` or `?focus=<id>` follow the same pattern: a thin outer component reads `useSearchParams()` and renders an inner component keyed by the query string, passing parsed initial values as props. This avoids state-sync effects and makes same-route navigation re-initialise the view. `useClearNewParam()` strips `?new` after the create dialog closes so refreshing does not reopen it.

## 4. Component organisation

```text
src/components/
├── ui/          shadcn-style Radix wrappers (button, card, dialog, sheet, dropdown-menu,
│                select, tabs, table, checkbox, switch, popover, tooltip, command, …)
├── layout/      app-shell.tsx, sidebar.tsx, topbar.tsx, mobile-nav.tsx
├── shared/      atoms.tsx (Money, PageHeader, EmptyState, StatusPill, CategoryLabel, IconGlyph,
│                ProgressBar, ColorSwatchPicker, IconPicker, ConfirmDialog, FieldError, …),
│                logo.tsx, theme-controls.tsx, command-palette.tsx,
│                notifications-sheet.tsx, shortcuts-dialog.tsx
├── charts/      chart-frame.tsx (ChartFrame, ChartTooltip, CHART_COLORS, AXIS_PROPS)
└── theme/       theme-script.tsx (inline pre-hydration script)
```

- `atoms.tsx` holds presentational primitives with no feature knowledge. `Money` reads formatters from context.
- `IconGlyph` renders stored icon keys via `createElement(resolveIcon(key))`; icon keys map through `ICON_MAP` in `src/lib/icons.ts` (curated Lucide set), so persisted data never breaks when icon libraries change.
- `ChartFrame` wraps every chart in a `<figure>` with caption, empty state, `role="img"` container labelled with a textual summary, and a screen-reader-only data table. The table sits inside an `sr-only` `<div>` wrapper because `sr-only` directly on a `<table>` does not constrain layout width in browsers (found via a mobile overflow test).
- Theme controls: `LandingThemeToggle` uses `useSyncExternalStore` over a `MutationObserver` on `<html class>`; `ThemeMenu` and `ThemeSegmented` are controlled by preference values.

## 5. Data flow

```text
User interaction (form, button, import wizard)
        │
        ▼
Feature component
        │ validates UI-specific rules (React Hook Form + Zod schema, amount parser)
        ▼
Repository function (src/lib/repositories/*)
        │ builds full entity, validates with Zod entity schema (assertValid),
        │ checks references (account/category exists, not archived, etc.),
        │ runs Dexie transaction when multiple tables are involved
        ▼
IndexedDB  ──►  Dexie liveQuery in AppShell re-runs loadAppData()
        │
        ▼
New snapshot flows through AppDataProvider ──► every screen re-renders
```

- Reads go through `useAppData()` (`src/hooks/use-app-data.ts`). The hook first reads the context provided by the shell; outside the shell (onboarding wizard) it falls back to its own `useLiveQuery`. The shell's snapshot is sorted deterministically: transactions newest-first, accounts/categories/budgets by name, recurring by next due date, goals by creation time, contributions/notifications newest-first, rules by priority, reminders by date.
- Derived values (balances, totals, budget progress, insights, chart series) are computed in `useMemo` from the snapshot plus the resolved reporting period. No derived totals are stored in the database.
- Dialogs and cross-feature actions are coordinated by the UI store: `openTransactionDialog({ transactionId?, defaults? })`, `setQuickExpenseOpen`, `setCommandOpen`, `setNotificationsOpen`, `setShortcutsOpen`.

### Reporting period

`useUIStore` keeps the selected preset and optional custom range so the top-bar selector (visible on the dashboard) and the dashboard share one period. Presets and previous-window logic live in `src/lib/dates/periods.ts` (`resolvePeriod`). The Reports page owns an independent filter set, and Insights reuses the shared period with its own selector.

## 6. State management

| State kind | Where it lives | Persistence |
|---|---|---|
| Financial data (accounts, transactions, budgets, goals, schedules, rules, notifications, rates, reminders, categories) | IndexedDB via Dexie | Persistent until cleared/reset or browser data removed |
| Preferences (`UserPreferences`: name, currency, locale, formats, week start, timezone, theme, reduced motion, onboarding flag, income estimate, irregular flag, warning threshold, notification switches) | `preferences` table in IndexedDB | Persistent |
| Theme & reduced motion mirrors for first paint | localStorage keys `pocketledger:theme`, `pocketledger:reduced-motion` | Read by the inline `ThemeScript` before hydration |
| Sidebar collapsed, shared reporting period/custom range | `useUIStore` with Zustand `persist` (`pocketledger:ui`) | localStorage; server-side fallback no-op storage |
| Ephemeral UI (command palette open, notifications sheet, transaction dialog, quick expense, shortcuts dialog) | `useUIStore` (not persisted) | none |
| Form fields | Local component state / React Hook Form | none |

Zustand is deliberately limited to interface state; there is no global store for financial data. Server rendering never touches localStorage or IndexedDB (`createJSONStorage` falls back to a no-op storage when `window` is undefined; `useAppData` does not run its querier on the server).

## 7. IndexedDB persistence

- Database class `PocketLedgerDatabase` (`src/lib/db/database.ts`) extends Dexie with 12 typed tables; `getDb()` lazily creates one instance in the browser and throws if called during SSR.
- Version 1 declares indexes for query paths actually used: dates, types, category/account ids, statuses, due dates, priority, `dedupeKey`, and multi-entry `*tags` on transactions.
- `loadAppData()` reads all tables in one `Promise.all` inside the shell's live query. Indexed fields are used for ordering (`transactions.date`, `recurringPayments.nextDueDate`, `savingsContributions.date`, `categorizationRules.priority`, `notifications.createdAt`, `reminders.date`); `savingsGoals` is sorted in memory because it does not index `createdAt` (querying a non-indexed field with `orderBy` threw a `SchemaError` in early browser testing, now fixed and covered indirectly by the E2E suite).
- Multi-table writes use `db.transaction("rw", tableA, tableB, …, async () => …)`: category delete with reassignment, goal completion with notification, recurring payment recording, CSV import, backup restore, demo scenario loading, empty workspace loading, reset, and clear-demo-data.

## 8. Repository abstraction

Repositories in `src/lib/repositories/` are plain async functions, not classes:

| Module | Responsibilities |
|---|---|
| `preferences.ts` | `getPreferences` (creates defaults on first run), `updatePreferences` (deep-merges notification flags, validates), `ensureBaseCategories` (seeds default categories + starter rules when empty) |
| `accounts.ts` | Create/update/archive/delete. Currency change blocked once transactions exist; archiving the last active account is refused; deleting an account referenced by transactions, transfers, or recurring rules throws `ACCOUNT_HAS_TRANSACTIONS` and suggests archiving |
| `categories.ts` | Create/update/delete with unique-name-per-type checks; type change blocked while in use; delete requires `reassignToId` of the same type when referenced, moving transactions, budgets, recurring items and rules atomically |
| `transactions.ts` | Create/update with cross-reference validation (accounts exist, not archived, categories exist, transfer destination differs, category cleared for transfers, cross-currency transfer requires received amount); delete, bulk delete, restore (undo), duplicate, bulk categorize (direction-aware), `findLikelyDuplicate`, validated `bulkAddTransactions` |
| `budgets.ts` | Create/update/delete; budgets only refer to expense categories or `null` (overall); custom ranges normalised |
| `recurring.ts` | Create/update/reschedule, status changes, delete (detaches transactions by nulling `recurringRuleId`), `recordRecurringPayment` (explicit, duplicate-protected, settles through `max(date, nextDueDate)`, advances or cancels the schedule) |
| `goals.ts` | Goal CRUD (currency locked once contributions exist), `addContribution` (optional completion status flip + once-only notification), `deleteContribution` (reopens a completed goal when below target), cascade delete |
| `rules.ts` | Rule CRUD; `applyRuleToExisting(ruleId, { overwrite })` — by default only uncategorized transactions are touched |
| `notifications.ts` | Add with `dedupeKey` check, bulk add, mark read / mark all read, delete, clear |
| `extras.ts` | Manual exchange-rate upsert/delete (inverse pair removed to avoid conflicts), reminders create/delete |
| `backup.ts` | `buildBackup`, `validateBackup`, `parseBackupText`, `restoreBackup` (atomic replace), `resetAllData`, `clearDemoData` |
| `validation.ts` | `assertValid(schema, value)` → throws `DomainError("VALIDATION_FAILED", firstIssue)` |

Errors are normalised by `src/lib/errors.ts`: `DomainError` carries a stable code (`VALIDATION_FAILED`, `NOT_FOUND`, `ACCOUNT_HAS_TRANSACTIONS`, `CATEGORY_IN_USE`, `LAST_ACCOUNT`, `INVALID_BACKUP`, `IMPORT_FAILED`, `INVALID_STATE`) and a user-safe message, surfaced through toasts and inline alerts.

## 9. Calculation, insight, notification, and CSV modules

- `src/lib/calculations/`: `currency.ts` (converter with direct/inverse/base-cross rates), `accounts.ts`, `transactions.ts` (cash flow, category & merchant breakdowns, time-series bucketing, weekday), `budgets.ts`, `recurring.ts` (anchored schedule engine), `goals.ts`, `categorization.ts` (rule matching + suggestion reason).
- `src/lib/insights/engine.ts`: `buildInsights(data, range, now)`, `buildMonthForecast(data, now)`, `detectSpendingAnomalies(data, now)`. All deterministic; no network or model calls.
- `src/lib/notifications/engine.ts`: `buildGeneratedNotifications(data, now)` returns drafts with dedupe keys tied to budget window, recurring due date, or goal target date. The shell pushes them once per session (and the notification sheet can re-run “Scan for alerts”).
- `src/lib/csv/`: `parse.ts` (PapaParse wrapper, file validation), `mapping.ts` (field rules, `suggestMapping`, `validateMapping`, sample statement), `normalize.ts` (date format detection/strict parsing, row normalisation, refund keyword detection, fingerprinting, duplicate detection, transaction building, error report rows), `export.ts` (transactions CSV, monthly summary, error report), `import-service.ts` (`runImport` — single Dexie transaction for transactions + success notification, failure notification on error).

## 10. Integration boundaries

`src/lib/integrations/bank-provider.ts` defines the only external-integration surface:

- `BANK_PROVIDERS`: `demo-institutions` (available) and `plaid-sandbox` (available: false) with user-facing notices.
- `DEMO_INSTITUTIONS`: three simulated institutions (checking, mobile wallet, USD card) with account templates and sample activity.
- `connectDemoInstitution(id)`: validates and stores a new account (`isDemo: true`, demo `institution`, ids prefixed `demo-acc` / `demo-txn`, transactions `source: "bank-demo"`), so “Clear demo data” can remove it later. The UI shows a warning that no bank is contacted and labels the account with a Demo badge.

No network requests exist in the codebase for banking, exchange rates, analytics, or fonts at runtime. Adding a real provider requires server route handlers (or a separate backend) for Plaid Link token creation, public-token exchange, encrypted access-token storage, and transaction sync/webhooks; the browser must only ever receive short-lived Link tokens and sanitised account/transaction data.

## 11. Theming, fonts, and rendering details

- Fonts: `Geist`, `Geist_Mono`, `Instrument_Serif` loaded via `next/font/google` in the root layout; CSS variables `--font-geist-sans`, `--font-geist-mono`, `--font-display`.
- `ThemeScript` in `<head>` reads localStorage and applies the `dark` class, `color-scheme`, and reduced-motion flag before paint to avoid flashing.
- `applyTheme`/`applyReducedMotion` mirror preferences to localStorage and the DOM; the shell keeps them in sync with the preferences row.
- Mobile navigation (`mobile-nav.tsx`) shows four primary destinations (Dashboard, Transactions, Budgets, Goals) plus a **More** sheet containing Calendar, Accounts, Recurring, Reports, Insights, Settings and quick actions.
- The root layout renders Sonner's `<Toaster richColors closeButton />` once; feature code calls `toast.success/info/error`, including undo actions for deletes and contribution removals.

## 12. Deployment architecture

### GitHub Pages (production)

- The public site is a static export deployed to <https://aliahasan399.github.io/Frontend-Project-pocketLedger/> by `.github/workflows/deploy.yml` on pushes to `main` and manual `workflow_dispatch`.
- Setting `GITHUB_PAGES=true` when running `next build` switches `next.config.ts` to `output: "export"`, `basePath: "/Frontend-Project-pocketLedger"`, `trailingSlash: true`, and `images: { unoptimized: true }`. The build writes the complete site to `out/`.
- `public/.nojekyll` is copied to `out/.nojekyll` and included in the uploaded Pages artifact (`include-hidden-files: true`) so GitHub Pages serves the `_next` directory verbatim.
- Every route is emitted as `out/<route>/index.html`; unknown paths receive the prerendered `404.html`. `next/link`, App Router navigation, `next/font` assets, and favicon URLs are all prefixed with the base path. Client-router segment prefetch payloads (for example `out/app/settings/__next.app.settings.__PAGE__.txt`) are static files alongside each route.
- The workflow's build job runs `next typegen`, `tsc --noEmit`, `eslint src`, `vitest run`, the Pages static export, and output verification before uploading the artifact. The deploy job uses GitHub's official Pages actions (`configure-pages`, `upload-pages-artifact`, `deploy-pages`) with job-scoped permissions (`pages: write`, `id-token: write` on deploy only). No repository secrets are used.
- There is no server runtime on GitHub Pages: no API routes, SSR, ISR, middleware, rewrites, or image optimizer. None are needed because the workspace is entirely client-side; the only server responsibility is serving static HTML/CSS/JS/font files over HTTPS.

### Local development and normal production builds

- `npm run dev`, `npm run build`, and `npm run start` do not set `GITHUB_PAGES`, so they keep the normal Next.js output and root-relative URLs used by Playwright and local development.
- There is no database, cron job, or secret required.
- Because data is browser-local, the same workspace is visible only in the same browser profile and origin. `http://localhost:3000`, `http://127.0.0.1:3100`, and `https://aliahasan399.github.io` each have separate storage; moving between them requires exporting and restoring a JSON backup.
