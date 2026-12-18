# Data model

PocketLedger stores everything in a single IndexedDB database named **`pocketledger`**, accessed through Dexie 4 (`src/lib/db/database.ts`). This document describes schema version 1 as shipped.

## 1. Conventions

- **Ids** are prefixed strings generated with `newId(prefix)`: `crypto.randomUUID()` without dashes, truncated to 12 hex characters, e.g. `txn_3f9c2ab41d07`. Default categories use stable ids (`cat-food-dining`, `cat-salary`, …). Demo data uses `demo-…` ids so it can be cleared independently.
- **Calendar dates** are local-date strings in `YYYY-MM-DD` form (type `IsoDate`). They sort lexicographically and are compared as strings, avoiding UTC shifts. Dates are inclusive at both ends in range calculations.
- **Timestamps** (createdAt/updatedAt) are ISO-8601 strings.
- **Money** is stored as **integer minor units** (`*Minor` fields), e.g. ৳1,250.50 = `125050`. All supported currencies use two decimal places (`MINOR_UNIT = 100`). Transaction, budget, recurring, goal, and contribution amounts are positive; direction is expressed by type or membership. Account opening balances and computed balances may be negative.
- **TypeScript source of truth:** `src/types/domain.ts`. **Runtime source of truth:** Zod schemas in `src/lib/db/schemas.ts`.

## 2. Tables and indexes

Dexie version 1 schema:

| # | Table | Indexes | Purpose |
|---|---|---|---|
| 1 | `preferences` | `id` (PK, always `"default"`) | Single row of user preferences |
| 2 | `accounts` | `id`, `type`, `currency`, `archived` | Cash, bank, savings, credit card, wallet, other |
| 3 | `categories` | `id`, `type`, `name` | Expense and income categories |
| 4 | `transactions` | `id`, `date`, `type`, `categoryId`, `accountId`, `transferAccountId`, `currency`, `recurringRuleId`, `*tags` (multi-entry) | The ledger |
| 5 | `budgets` | `id`, `categoryId`, `period`, `startDate` | Spending limits |
| 6 | `recurringPayments` | `id`, `status`, `nextDueDate`, `categoryId`, `accountId` | Bills, subscriptions, expected income |
| 7 | `savingsGoals` | `id`, `status` | Savings targets |
| 8 | `savingsContributions` | `id`, `goalId`, `date` | Contribution ledger per goal |
| 9 | `categorizationRules` | `id`, `categoryId`, `priority` | Deterministic keyword rules |
| 10 | `notifications` | `id`, `read`, `createdAt`, `type`, `dedupeKey` | In-app notification centre |
| 11 | `exchangeRates` | `id`, `baseCurrency`, `targetCurrency` | Manual FX rates |
| 12 | `reminders` | `id`, `date` | Personal calendar reminders |

Notes:

- These are the primary keys (`id` first) plus secondary indexes. The app queries indexed fields for ordering (dates, next due date, priority, notification createdAt) and does account/category filtering either through indexed `where(...)` queries in repositories or in memory over the snapshot.
- `savingsGoals.createdAt` is **not** indexed; the snapshot loader sorts goals in memory instead of calling `orderBy("createdAt")`.

## 3. Entities

### 3.1 `UserPreferences` (`preferences`)

| Field | Type | Notes |
|---|---|---|
| `id` | `"default"` | Single-row table |
| `displayName` | string | Trimmed, max 60; used for initials and dashboard greeting |
| `baseCurrency` | `"BDT" \| "USD" \| "EUR" \| "GBP" \| "INR" \| "CAD" \| "AUD"` | Reporting currency |
| `locale` | string | e.g. `en-BD`, `en-US`, `de-DE` |
| `dateFormat` | `dd/MM/yyyy \| MM/dd/yyyy \| yyyy-MM-dd \| d MMM yyyy` | Display formatting only; stored dates stay ISO |
| `numberFormat` | `indian \| western` | Grouping style (`1,20,000` vs `120,000`) |
| `firstDayOfWeek` | `0 \| 1 \| 6` | Calendars, weekly charts, week views |
| `timezone` | string | Stored/editable; date maths uses the browser's local calendar (documented limitation) |
| `theme` | `light \| dark \| system` | Mirrored to localStorage for first paint |
| `reducedMotion` | `system \| reduce` | Mirrored to localStorage |
| `onboardingCompleted` | boolean | Gates `/app` routes |
| `monthlyIncomeEstimateMinor` | integer \| null | Optional planning reference only; never treated as a transaction |
| `irregularIncome` | boolean | Preference flag |
| `budgetWarningThreshold` | number (0–200) | Default threshold for new budgets (default 80) |
| `notifications` | object | `budgetWarnings`, `upcomingBills`, `subscriptionReminders`, `savingsReminders`, `browserNotifications` (all boolean, default true except browser) |
| `createdAt`, `updatedAt` | timestamps | |

### 3.2 `Account` (`accounts`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | `acc_…` or `demo-acc-…` |
| `name` | string (1–60) | |
| `type` | `cash \| bank \| savings \| credit_card \| wallet \| other` | Default icon chosen by type |
| `currency` | currency code | Locked once any transaction references the account |
| `openingBalanceMinor` | integer (may be negative) | Balance before recorded transactions |
| `archived` | boolean | Archived accounts are excluded from totals, pickers, and new transactions; at least one account must stay active |
| `color`, `icon` | strings | Hex colour and curated icon key |
| `institution` | string? | Free text, e.g. “Demo Bank (simulated)” |
| `isDemo` | boolean? | True for demo scenarios and simulated bank connections |
| `createdAt`, `updatedAt` | timestamps | |

Relationships: transactions reference `accounts.id` through `accountId` and (for transfers) `transferAccountId`; recurring payments reference `accountId`; budgets/goals use their own currency fields.

### 3.3 `Category` (`categories`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | Default ids stable (`cat-…`), custom `cat_<random>` |
| `name` | string (1–40) | Unique per type (case-insensitive) |
| `type` | `expense \| income` | Immutable while referenced by transactions/budgets/recurring items |
| `color`, `icon` | strings | |
| `isDefault` | boolean | Default categories stay editable |

Seed categories (14 expense, 6 income): Food & Dining, Groceries, Transportation, Housing, Utilities, Healthcare, Education, Shopping, Entertainment, Personal Care, Travel, Subscriptions, Family, Other; Salary, Freelance, Business, Investments, Gifts, Other Income.

### 3.4 `Transaction` (`transactions`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | `txn_…` |
| `description` | string (1–160) | Required |
| `merchant` | string (≤120) | Defaults to description when omitted |
| `amountMinor` | positive integer | Magnitude only |
| `currency` | currency code | Normally the source account's currency |
| `type` | `expense \| income \| transfer \| refund` | |
| `categoryId` | string \| null | Must be `null` for transfers (enforced by schema); may be `null` (Uncategorized) for others |
| `accountId` | string | Source account |
| `transferAccountId` | string \| null? | Required for transfers, must differ from `accountId`; null for others |
| `transferAmountMinor` | positive integer \| null? | Amount credited to the destination when currencies differ; same-currency transfers set it equal to `amountMinor` |
| `date` | ISO date | |
| `notes` | string (≤2000) | |
| `tags` | string[] (≤20, each ≤30 chars) | Normalised lowercase, `#` stripped, spaces → hyphens, deduplicated |
| `source` | `manual \| import \| recurring \| demo \| bank-demo` | Provenance |
| `recurringRuleId` | string \| null? | Links payments recorded from a schedule |
| `importBatchId` | string \| null? | Groups rows of one CSV import |
| `createdAt`, `updatedAt` | timestamps | |

Validation (`transactionSchema`) includes a `superRefine`: transfers require a destination different from the source and must not carry a category; non-transfers must not carry a transfer destination.

### 3.5 `Budget` (`budgets`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | `bud_…` |
| `name` | string | |
| `amountMinor` | positive integer | Limit in `currency` |
| `currency` | currency code | Defaults to base currency in the form |
| `categoryId` | string \| null | `null` = overall limit across all expense categories; otherwise must be an **expense** category |
| `period` | `monthly \| weekly \| custom` | |
| `startDate` | ISO date | Monthly: budget active from this date's month; Weekly: anchor of 7-day blocks; Custom: range start |
| `endDate` | ISO date \| null? | Required for `custom` (≥ startDate); normalised to null otherwise |
| `warningThreshold` | number 1–200 | Percent at which status becomes *warning* |
| `createdAt`, `updatedAt` | timestamps | |

### 3.6 `RecurringPayment` (`recurringPayments`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | `rec_…` |
| `name` | string | |
| `amountMinor` | positive integer | |
| `currency` | currency code | |
| `type` | `expense \| income` | Direction; category type must match |
| `categoryId` | string \| null | |
| `accountId` | string | Must exist |
| `frequency` | `weekly \| biweekly \| monthly \| bimonthly \| quarterly \| yearly \| custom` | |
| `interval` | integer ≥ 1 | Used for `custom` (days); stored as 1 for other frequencies |
| `startDate` | ISO date | Schedule anchor; occurrence `n` is computed from this date |
| `nextDueDate` | ISO date | First unpaid occurrence; advanced only when a payment is recorded |
| `endDate` | ISO date \| null? | Optional end of schedule |
| `status` | `active \| paused \| cancelled` | |
| `reminderDaysBefore` | integer 0–30 | Alert window |
| `notes` | string | |
| `createdAt`, `updatedAt` | timestamps | |

### 3.7 `SavingsGoal` (`savingsGoals`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | `goal_…` |
| `name` | string | |
| `targetAmountMinor` | positive integer | |
| `currency` | currency code | Locked once contributions exist |
| `targetDate` | ISO date \| null? | Used for required-monthly and overdue status |
| `monthlyContributionMinor` | integer ≥ 0 \| null? | Drives the projected completion date |
| `icon`, `color` | strings | |
| `notes` | string | |
| `status` | `active \| completed \| archived` | Managed automatically on completion/reopening; archived goals reject contributions |
| `createdAt`, `updatedAt` | timestamps | |

**`currentAmount` is intentionally not stored.** Saved total, progress, remaining, required monthly, and projected completion are always derived from `savingsContributions`.

### 3.8 `SavingsContribution` (`savingsContributions`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | `contrib_…` |
| `goalId` | string | References `savingsGoals.id`; deleted with the goal |
| `amountMinor` | positive integer | |
| `currency` | currency code | Set to the goal's currency when added |
| `date` | ISO date | |
| `notes` | string | |
| `createdAt` | timestamp | |

### 3.9 `CategorizationRule` (`categorizationRules`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | `rule_…`; starter rules use stable ids (`rule-uber`, …) |
| `name` | string | |
| `field` | `merchant \| description \| either` | |
| `matchingType` | `contains \| equals \| starts_with` | Case-insensitive, whitespace-collapsed; no regex |
| `matchingValue` | string | Trimmed, whitespace collapsed |
| `categoryId` | string | Must exist; direction must match the transaction for the rule to apply |
| `priority` | integer 0–9999 | Lower number is checked first; ties broken by name |
| `enabled` | boolean | |
| `createdAt`, `updatedAt` | timestamps | |

Starter rules (created for empty workspaces and demo scenarios): Uber/Pathao → Transportation, Netflix/Spotify → Subscriptions, “electricity” description → Utilities, “grocery” merchant → Groceries (omitted in the student scenario so the demo shows uncategorised items).

### 3.10 `AppNotification` (`notifications`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | `ntf_…` |
| `title`, `description` | strings | |
| `type` | `budget-warning \| budget-exceeded \| subscription \| bill-due \| savings-milestone \| import-success \| import-failed \| data-warning \| info` | Drives icon/tone |
| `read` | boolean | |
| `createdAt` | timestamp | |
| `relatedHref` | string \| null? | In-app navigation target |
| `dedupeKey` | string \| null? | Prevents duplicates: `budget-exceeded:<budgetId>:<windowKey>`, `budget-warning:…`, `recurring:<ruleId>:<dueDate>`, `goal-deadline:<goalId>:<targetDate>`, `goal-complete:<goalId>` |

### 3.11 `CurrencyExchangeRate` (`exchangeRates`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | Composite `${baseCurrency}_${targetCurrency}` |
| `baseCurrency`, `targetCurrency` | currency codes | Must differ |
| `rate` | positive number | Units of target per 1 unit of base |
| `effectiveDate` | ISO date | Informational; the converter uses the stored pair |
| `source` | `"manual"` | Only manual rates exist |

One rate per pair: saving `USD_BDT` deletes any stored `BDT_USD` (and vice versa). The converter also inverts rates and can cross through the base currency.

### 3.12 `CalendarReminder` (`reminders`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | `rem_…` |
| `title` | string (1–80) | |
| `date` | ISO date | |
| `notes` | string | |
| `createdAt` | timestamp | |

## 4. Relationships

```text
Account 1 ──── * Transaction (accountId)
Account 1 ──── * Transaction (transferAccountId, transfers only)
Account 1 ──── * RecurringPayment
Category 1 ─── * Transaction (categoryId, null allowed)
Category 1 ─── * Budget            (categoryId null = overall; reassigned on category delete)
Category 1 ─── * RecurringPayment
Category 1 ─── * CategorizationRule
RecurringPayment 1 ── * Transaction (recurringRuleId, nulled when rule deleted)
SavingsGoal 1 ── * SavingsContribution (goalId, cascade deleted)
CurrencyExchangeRate       independent (pair-keyed)
Reminder                    independent
Notification                independent (optional relatedHref + dedupeKey)
```

Referential integrity is enforced in repositories and Dexie transactions rather than by foreign keys (IndexedDB has none):

- Transactions require an existing source account and (for transfers) destination account; categories must exist when set.
- Recurring payments require an existing account and a category of matching direction when set.
- Budgets require an expense category when not overall.
- Deleting an account with references is refused (archive instead).
- Deleting a used category requires a same-type replacement; transactions, budgets, recurring payments, and rules are moved atomically.
- Deleting a goal cascades to its contributions.
- Deleting a recurring rule first sets `recurringRuleId = null` on its recorded transactions so history stays intact.

## 5. Zod validation

Schemas live in `src/lib/db/schemas.ts`. Repository functions construct the full entity and call `assertValid(schema, candidate)` (`src/lib/repositories/validation.ts`), which throws `DomainError("VALIDATION_FAILED", firstIssueMessage)` before anything is written.

| Schema | Extra rules |
|---|---|
| `preferencesSchema` | Literal `id: "default"`, limits on string lengths, threshold 0–200 |
| `accountSchema` | Name required, opening balance integer (may be negative) |
| `categorySchema` | Name required, colour/icon required |
| `transactionSchema` | Positive integer amount; ISO date; transfer `superRefine` (destination required and different; category must be null; non-transfers must not have a destination) |
| `budgetSchema` | Positive limit, threshold 1–200, `custom` requires `endDate ≥ startDate` |
| `recurringPaymentSchema` | Positive amount, interval 1–365, reminder 0–30, valid dates |
| `savingsGoalSchema` | Positive target, optional non-negative monthly contribution |
| `savingsContributionSchema` | Positive amount, goalId required |
| `categorizationRuleSchema` | Non-empty name/matching value, priority 0–9999 |
| `notificationSchema` | Non-empty title, valid type, read flag |
| `exchangeRateSchema` | Positive finite rate, `source: "manual"` |
| `reminderSchema` | Non-empty title, ISO date |
| `backupSchema` | Envelope `{ app: "pocketledger", version: 1, exportedAt, data }` where `data` contains all 12 arrays; preferences must contain at least one row |

Form schemas (e.g. `src/features/transactions/transaction-form-schema.ts`) are UI-level Zod schemas used with React Hook Form for immediate inline validation before the repository runs its own checks. The transaction form schema is created per render so transfer rules can inspect the selected accounts' currencies.

## 6. Database versioning & migrations

- The database is at **version 1** with the schema shown above. No migration has been needed yet.
- **Rule:** never edit an existing `version(n).stores(...)` declaration once shipped. For a schema change, bump the version and add an upgrade block:

```ts
this.version(2)
  .stores({
    // Full store definitions for version 2 (Dexie diffs against version 1)
    savingsGoals: "id, status, createdAt",
  })
  .upgrade(async (tx) => {
    // Backfill or transform rows here
    const goals = await tx.table("savingsGoals").toArray();
    await tx.table("savingsGoals").bulkPut(goals.map((goal) => ({ ...goal, createdAt: goal.createdAt ?? new Date().toISOString() })));
  });
```

- Backup files carry their own `version: 1`. A future backup format change must keep `backupSchema` able to parse older versions or explicitly reject them with a clear `INVALID_BACKUP` message.
- If a browser holds a newer database version than the code expects (e.g. after downgrading), Dexie refuses to open it; the app surfaces the error through its error boundary rather than deleting data.

## 7. Data lifecycle

| Stage | Behaviour |
|---|---|
| **First run** | `getPreferences()` creates the default preferences row (`onboardingCompleted: false`). Visiting `/app` redirects to `/onboarding`. |
| **Onboarding finish** | Preferences are updated with the chosen profile/regional settings and `onboardingCompleted: true`. Data source: **demo scenario** → replaces workspace tables with the generated dataset and keeps preferences; **empty / CSV** → clears workspace tables and seeds default categories + starter rules; optional first monthly budget is created when chosen and a limit was entered. |
| **Create / edit / delete** | Through repositories with validation and toasts; deletes of transactions, contributions, and bulk deletes offer Undo via restore/add. |
| **CSV import** | Valid rows validated and bulk-inserted in one transaction with an `import-success` notification; failures record `import-failed` and throw without partial writes. |
| **Recurring payment** | Only created on explicit user action; duplicate-rejected per schedule and date; advances `nextDueDate`. |
| **Goal contribution** | Ledger entry; reaching the target flips goal status to `completed` and emits one `savings-milestone` notification; deleting a contribution below target reopens the goal. |
| **JSON backup** | Export builds the envelope from all tables. Restore validates the whole file, then clears and bulk-puts all tables in one Dexie transaction — a failed write rolls back, leaving existing data intact. |
| **Clear demo data** | Removes accounts with `isDemo` or `demo-` ids (plus their transactions) and rows with `demo-` ids across transactions, budgets, recurring payments, goals, contributions, rules, notifications, reminders. Categories, starter rules, and user-created records stay. |
| **Reset application** | Clears all 12 tables (including preferences) in one transaction; the app redirects to onboarding. |

## 8. Demo scenarios

`src/lib/seed/scenarios.ts` builds deterministic datasets (`buildDemoDataset(scenarioId, now)`, seeded PRNG) for four scenarios: `salaried`, `student`, `freelancer`, `household`.

- Six months of dated activity ending at `now`; income and key bills come from recurring rules anchored around today so the dashboard always has live upcoming payments and current-month budgets.
- Budgets are calibrated from the generated current-month spending: one exceeded, one or more in the warning band (≥ 80 %), and the rest on track.
- A manual USD→BDT sample rate (122.5) accompanies USD accounts; every record is fictional and id-prefixed `demo-`.
- `loadDemoScenario()` replaces workspace tables (keeping preferences) and sets `onboardingCompleted`; `loadEmptyWorkspace()` creates default categories + starter rules.

The seed dataset has integrity tests (`src/lib/seed/__tests__/scenarios.test.ts`) verifying references, date bounds, positive balances, budget status coverage, and determinism.
