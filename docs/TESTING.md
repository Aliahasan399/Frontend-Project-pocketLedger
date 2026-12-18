# Testing

PocketLedger's correctness depends on calculations and data integrity, so testing is weighted towards those layers and supplemented with end-to-end flows in a real browser.

## 1. Test stack

| Layer | Tool | Location |
|---|---|---|
| Unit & repository & component tests | **Vitest 5** + jsdom, Testing Library, `fake-indexeddb` | `src/**/__tests__/*.test.ts(x)` |
| End-to-end | **Playwright 1.66** using the installed Chrome channel | `tests/e2e/*.spec.ts` + `helpers.ts` |
| Types | `tsc --noEmit` (strict) | `tsconfig.json` |
| Lint | ESLint 10 (`eslint-config-next` core-web-vitals + TypeScript + React Hooks rules) | `eslint.config.mjs` |
| Production build | `next build` (Turbopack) | `next.config.ts` |
| Static export & deploy | `GITHUB_PAGES=true npm run build` + GitHub Actions Pages workflow | `out/`, `.github/workflows/deploy.yml` |

Configuration:

- `vitest.config.mts`: jsdom environment, globals, setup file `src/test/setup.ts`, `pool: "threads"` (faster on slow/virtualised disks), `testTimeout: 20s`, `@` alias via `import.meta.dirname`.
- `playwright.config.ts`: `testDir: tests/e2e`, `workers: 1`, `fullyParallel: false`, `timeout: 90s`, `expect.timeout: 12s`, `baseURL: http://127.0.0.1:3100`, `channel: "chrome"`, `headless: true`, default viewport 1440×900, traces retained on failure, screenshots on failure, `webServer` runs `npm run start -- -p 3100` with `reuseExistingServer: true`. **Run `npm run build` before `npx playwright test`** because the web server serves the production build.

## 2. Commands

```bash
npx next typegen          # generate Next.js route types on a clean checkout
npx tsc --noEmit          # type check
npx eslint src            # lint (errors and warnings)
npx vitest run            # unit + repository + component tests
npm run build             # production build (required before E2E)
npx playwright test       # end-to-end (auto-starts next start on :3100 or reuses one)
GITHUB_PAGES=true npm run build   # static export to out/ for GitHub Pages
```

Other useful commands: `npm run test:watch` for Vitest watch mode, `npx playwright test tests/e2e/02-transactions.spec.ts` for one spec, `npx vitest run src/lib/csv` for one folder.

## 3. Unit tests (pure modules)

| File | What it covers |
|---|---|
| `src/lib/formatting/__tests__/money.test.ts` | `toMinor`/`toMajor` integer conversion and float safety; `parseAmountInput` for decimals, thousands separators, currency symbols, negatives, parentheses, European decimals, malformed inputs; `formatMinor` with South Asian vs Western grouping, zero-decimal trimming, CAD/AUD symbols, negative/sign display; compact chart formatting; percentage fallback |
| `src/lib/dates/__tests__/periods.test.ts` | All period presets with fixed reference dates (including leap-year February and year boundaries), previous-window computation, custom range ordering/fallbacks, `precedingRange`, date display formats, strict ISO parsing |
| `src/lib/calculations/__tests__/cashflow.test.ts` | Account balances including refunds/transfers and cross-currency transfers; total balance with/without rates and inverse rates; cash-flow summary excluding transfers and out-of-range rows, netting refunds, converting foreign currency, missing-rate handling, zero-income savings rate; percent change; category and merchant breakdowns; daily/weekly/monthly series bucketing; zero-activity buckets; top spending weekday; highest weekday |
| `src/lib/calculations/__tests__/budgets.test.ts` | Monthly/weekly/custom windows; inactive budgets; category filtering; refunds reducing spend; income/transfer exclusion; thresholds; custom threshold; zero spending; overall budgets; foreign currency conversion and unconverted flagging; zero limits; recommendations (exceeded, increase ≥ 15 %, no baseline) |
| `src/lib/calculations/__tests__/recurring.test.ts` | Anchored month-end scheduling (Jan 31 → Feb 28 → Mar 31), leap years, all frequencies; `firstOccurrenceOnOrAfter`; `advanceDueDate` incl. end dates and late recording; `occurrencesInRange` (monthly and mid-cycle weekly); calendar expansion skipping paid occurrences and inactive rules; monthly/yearly equivalents for every frequency incl. custom days; due-date classification; upcoming payments incl. overdue always included |
| `src/lib/calculations/__tests__/goals-categorization.test.ts` | Goal progress from contributions only; over-funding/completion; required monthly for future targets; overdue targets; zero targets; archived-goal summaries; rule matching (contains/equals/starts_with), field targeting (`merchant`, `description`, `either`), priority and tie-breaking, disabled rules, direction filtering, transfers never categorized, rule value normalisation |
| `src/lib/csv/__tests__/csv.test.ts` | CSV parsing (BOM, quoted commas, CRLF, semicolons, header trimming, empty files); mapping suggestions incl. debit-card false positives; mapping validation conflicts; strict date parsing and impossible dates; unambiguous detection vs ambiguous refusal; row normalisation with debit/credit, signed amounts, refunds, unknown categories, invalid currency, zero/bad numbers, both debit & credit; duplicate detection (existing, in-file, other accounts); strategies skip/import-all/review; error report CSV; signed transaction export & transfer labels; monthly summary |
| `src/lib/seed/__tests__/scenarios.test.ts` | Determinism for a fixed date; referential integrity for all four scenarios (accounts, categories, rules, budgets, goals, contributions); amount/date bounds; all four transaction types present; six months of data; budget state calibration (warning, exceeded, on-track); positive balances with USD conversion; freelancer irregular income; scenario differences |
| `src/lib/insights/__tests__/engine.test.ts` | Insights from the salaried demo (non-empty fields, savings-rate observation, budget warning + exceeded, severity ordering); empty data returns nothing; no invented category trend without a previous period; forecast separating actuals/scheduled/variable spending, equality with cash-flow summary, assumptions text, empty-ledger handling; anomaly detection flags a true outlier, ignores categories with fewer than six baseline expenses, and leaves normal expenses alone |
| `src/features/transactions/__tests__/transaction-form-schema.test.ts` | Form schema: formatted amounts accepted; empty/invalid/zero/negative amounts rejected with messages; description/account/date requirements; transfer destination required and different from source; cross-currency transfers require a positive received amount |

## 4. Repository tests (`fake-indexeddb`)

`src/lib/repositories/__tests__/repositories.test.ts` runs Dexie against an in-memory IndexedDB (`fake-indexeddb/auto`) and covers **17 tests** across the data layer:

- Preferences defaults, validation, and notification-flag merging.
- Accounts: refusing deletion when referenced (archive advice); last-active-account archive guard; currency lock with transactions; rename.
- Transactions: transfer validation (missing/different destination); create/update/duplicate/delete/restore (undo); tag normalisation; likely-duplicate detection; direction-aware bulk categorisation (income transaction unchanged by an expense category); archived-account rejection.
- Categories: duplicate-name rejection; reassign-before-delete moving transactions, budgets, and rules atomically; type-change blocked while in use.
- Recurring: schedule created from today; recording once per date (duplicate rejected); schedule advances after early/late recording; recompute on frequency change; deletion detaches recorded transactions.
- Goals: contribution ledger completion at target with one deduplicated notification; reopening after contribution removal; currency change blocked with contributions; positive-amount validation.
- Rules: apply only to uncategorised transactions by default; overwrite requires the explicit option.
- Budgets: income categories rejected.
- CSV import service: atomic import with notification; re-run skips duplicates.
- Backups: demo loading, JSON backup round-trip restore, invalid JSON/schema rejection, clear-demo preserves user data, reset clears all tables.

## 5. Component tests (Testing Library, jsdom)

`src/components/shared/__tests__/ui.test.tsx`:

- `Money` formatting and signed display.
- `ProgressBar` clamping (values over 100, negative, `NaN`) and `aria-valuenow`.
- `StatusPill` renders text plus tone classes.
- `ColorSwatchPicker` `aria-pressed` and selection callback.
- `ThemeSegmented` radiogroup semantics and change callback.
- `ProductWalkthrough` tab switching updates `aria-selected` and panel content (with `next/link` mocked).

Setup (`src/test/setup.ts`) registers jest-dom matchers and polyfills `matchMedia` and `ResizeObserver` for jsdom. Fixtures (`src/test/fixtures.ts`) build entities with sequential ids.

## 6. Playwright end-to-end coverage

Helpers (`tests/e2e/helpers.ts`): `watchForErrors` (collects console errors and page errors), `enterDemo` (first visit → onboarding → “Skip setup and explore the demo” → dashboard), `gotoApp`, `expectNoHorizontalOverflow`, `selectOption`, `addTransaction`.

| Spec | Flows |
|---|---|
| `01-landing-onboarding.spec.ts` | Landing hero, sections, FAQ `<details>`, walkthrough tabs, docs/privacy/404 pages, footer links; full first-visit flow: landing → Explore Demo → onboarding steps (name, income, sample data) → dashboard with greeting, stat cards, sections, no overflow; reload persistence; empty-workspace onboarding path showing empty states on dashboard, transactions, and accounts |
| `02-transactions.spec.ts` | Add expense with category; duplicate warning → “Go back and edit”; edit amount; reload persistence; delete with undo toast; quick expense from header menu; dashboard totals update after adding an expense; same-currency transfer leaves income, expenses, net, and total balance unchanged |
| `03-planning.spec.ts` | Create a fresh category; create a budget for it and watch 0 % → 85 % “Near limit” → 105 % “Over budget” as related expenses are added, with remaining-amount copy; recurring payment created for today → “Due today” → record → due date advances → transaction appears in ledger → pause & resume; savings goal created → contribution 40 % → second contribution completes with milestone toast and “Goal reached”, persists across reload, history shows both contributions |
| `04-csv-import.spec.ts` | Non-CSV upload rejected with a clear message; full wizard: preview counts → mapping with ambiguous dates blocked until format chosen → review with 3 valid / 1 invalid → atomic import → error report download → ledger rows correct (debit, credit, refund, date) → re-import flags 3 duplicates → “Import 0” disabled → “Choose each one” + tick row 3 → import 1 |
| `05-data-backup.spec.ts` | Marker transaction persists across reload; JSON backup exported and validated (envelope, version, contents); malformed/non-JSON files rejected; marker deleted; backup restored through confirmation with summary; marker visible again |
| `06-responsive-keyboard.spec.ts` | Desktop (1440×900): every route title and zero horizontal overflow, `Ctrl+K` palette with Netflix search result, `N`/`Q`/`?` dialogs with Escape, dark theme persists across reload then back to light, notification centre opens; Mobile (390×844): bottom navigation, More sheet → Reports, drawer → Settings, every route without overflow, quick expense via More sheet, landing mobile menu → onboarding. Separate mobile landing overflow test |

Each test asserts no unexpected console/page errors. The 404 page test ignores only the browser's expected “status of 404” resource message for the 404 document itself.

## 7. Verified results

Final verification run for the released commit (see the release report for the exact commit hash):

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | **Passed — 0 errors** |
| ESLint | `npx eslint src` | **0 errors, 0 warnings** |
| Vitest | `npx vitest run` | **12 files, 174 tests — 174 passed** |
| Production build | `npm run build` | **Passed — 15 routes prerendered** |
| Playwright | `npx playwright test` | **6 spec files, 17 tests — 17 passed** |
| GitHub Pages static export | `GITHUB_PAGES=true npm run build` | **Passed — 14 page routes + 404.html, .nojekyll, flat prefetch payloads** |
| Local static-server export check | Playwright against `out/` at `/Frontend-Project-pocketLedger/` | **72 / 72 browser checks passed** |
| Hosted site verification | Playwright against <https://aliahasan399.github.io/Frontend-Project-pocketLedger/> | **72 / 72 browser checks passed** |

The Vitest totals comprise 10 pure/unit files (150 tests), 1 repository file (17 tests), and 1 component file (7 tests); Playwright adds 17 browser-level flows.

### CI/CD and hosted verification

The GitHub Actions workflow `.github/workflows/deploy.yml` runs on every push to `main` and on `workflow_dispatch`: `npm ci`, `npx next typegen`, `npx tsc --noEmit`, `npx eslint src`, `npx vitest run`, `GITHUB_PAGES=true npm run build`, static-output checks (all route files, `.nojekyll`, favicon, prefixed links/assets, flat client-router prefetch payloads, and no `/api/` references), artifact upload, and deploy to GitHub Pages.

The static export was exercised locally with a static HTTP server mounted at `/Frontend-Project-pocketLedger/` and then on the deployed site at <https://aliahasan399.github.io/Frontend-Project-pocketLedger/> in headless Chrome. Both runs covered all 14 routes with direct loads and reloads, demo onboarding and IndexedDB seeding/persistence, browser back/forward, command palette, theme persistence, custom 404, zero console/page errors, zero unexpected 4xx/5xx responses, and no horizontal overflow at 1440×900 and 390×844.

## 8. Browser coverage

- **Tested:** Chrome (installed stable channel) in headless mode on Windows 11, at 1440×900 desktop and 390×844 mobile (2× device scale for screenshots; Playwright mobile viewport with touch emulation, not a physical device).
- **Not configured:** Firefox, WebKit/Safari, Edge channel, physical iOS/Android devices, screen readers (NVDA/VoiceOver), and browser-matrix runs.
- The production server is exercised in E2E; the development server is not part of the automated suite.

## 9. Screenshot verification

`scripts/capture-screenshots.mjs` drives the same production server in installed Chrome and captures 23 PNGs into `docs/screenshots/` (landing hero and features, onboarding, dashboard light and dark, transactions, budgets, accounts, recurring, savings goals, analytics, calendar, insights, four settings tabs, CSV import preview, command palette, and four mobile screens). The script waits for the onboarding toast to dismiss before capturing the dashboard. Captured screenshots are reviewed manually; there is no automated pixel-diff baseline.

## 10. Known testing limitations

- No automated accessibility audit (axe-core/Lighthouse) is wired into CI; accessibility is supported by semantic roles, labels, keyboard shortcuts, and Playwright role-based queries.
- No visual regression snapshots; layout regressions are caught only by overflow assertions and title checks plus manual screenshot review.
- No component tests for the large feature views (transactions table, reports, calendar) beyond schema/unit coverage and the Playwright flows.
- `fake-indexeddb` covers repository behaviour but not every browser quirk of IndexedDB; Playwright exercises real IndexedDB in Chrome.
- Tests run sequentially (`workers: 1`) to keep IndexedDB state isolated per browser context; the suite takes roughly three minutes locally.
- CI (`.github/workflows/deploy.yml`) runs type generation, TypeScript, ESLint, Vitest, and the GitHub Pages static export on Linux. Playwright is not yet part of CI because it depends on the installed Chrome channel; the 17 E2E tests and the 72-check browser verification passes were run locally on Windows (the hosted pass against the live GitHub Pages URL).
- Time-dependent tests use fixed reference dates (`new Date(2026, 2, 15)` etc.) or demo data generated relative to the current date; the E2E suite runs the demo scenario relative to the day it executes.
- The E2E suite assumes the installed Chrome channel; see the README prerequisite note for machines without Chrome.
