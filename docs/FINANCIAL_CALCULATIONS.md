# Financial calculations

Every number PocketLedger shows comes from the pure functions in `src/lib/calculations/`, `src/lib/insights/`, and `src/lib/csv/`. This document states the exact rules those functions implement so they can be audited, tested, or reused.

## 1. Monetary representation

- Amounts are stored and computed as **integers in minor units** (`amountMinor`). All supported currencies (BDT, USD, EUR, GBP, INR, CAD, AUD) have two decimals, so 1 major unit = 100 minor units.
- `toMinor(major) = Math.round((major + Number.EPSILON) * 100)`; `toMajor(minor) = minor / 100` is used only for display and `Intl` formatting.
- **Direction is separate from magnitude.** `Transaction.amountMinor`, `Budget.amountMinor`, `RecurringPayment.amountMinor`, `SavingsGoal.targetAmountMinor`, and `SavingsContribution.amountMinor` are always positive. `Transaction.type` (`expense`, `income`, `transfer`, `refund`) determines the sign of its effect. `Account.openingBalanceMinor` may be negative (credit-card debt).
- **Parsing user input** (`parseAmountInput`) strips currency symbols/spaces, normalises unicode minus signs, interprets parentheses as negative, supports `1,250.50` and `1.234,56`, treats the right-most separator as a decimal mark only when followed by 1–2 digits, and rejects malformed repeats such as `1.2.3.4`.
- **Formatting** (`formatMinor`) uses `Intl.NumberFormat` with the language from the chosen locale and the region from the number-format preference (`en-IN` for South Asian grouping `1,20,000`, `en-US` for Western `120,000`). Zero minor digits are omitted unless a fractional part exists; CAD/AUD use their explicit `CA$`/`A$` symbols.

## 2. Date boundaries

- Dates are local calendar dates stored as `YYYY-MM-DD`. Range checks are string comparisons with **inclusive** boundaries: `date >= start && date <= end`.
- `resolvePeriod(preset, custom, now)` returns `{ start, end, label, previous, hasComparablePrevious, days }`:

| Preset | Current range | Previous range |
|---|---|---|
| `this-month` | First day of the current month → last day of the current month | Previous full calendar month |
| `last-month` | Previous full calendar month | The month before that |
| `last-30-days` | `today − 29 days` → today (30 inclusive days) | The 30 days immediately before the current range |
| `last-3-months` | Same date 3 months before today → today | The equal-length range immediately before |
| `this-year` | 1 January of the current year → today | 1 January of the previous year → same window last year (day clamped to 28 for February) |
| `all-time` | `1970-01-01` → today | None (`hasComparablePrevious: false`) |
| `custom` | Provided start/end (reversed inputs are ordered) | Equal-length range immediately before |

- Rolling and custom previous ranges are computed by `precedingRange`: equal inclusive day count, ending the day before the current range starts.
- `this-month` intentionally spans the **whole calendar month**, so mid-month comparisons are against the full previous month. Other rolling presets compare equal-length windows.
- Calendar helpers use date-fns on local `Date` objects built from parsed `YYYY-MM-DD` values (`parseISO`), avoiding UTC conversion.

## 3. Account balances

Implemented in `src/lib/calculations/accounts.ts`.

```text
Balance(account) =
    openingBalanceMinor
  + Σ income.amountMinor                         (accountId = account)
  + Σ refund.amountMinor                         (accountId = account)
  + Σ transferAmountMinor ?? amountMinor         (type = transfer, transferAccountId = account)
  − Σ expense.amountMinor                        (accountId = account)
  − Σ transfer.amountMinor                       (type = transfer, accountId = account)
```

- A transaction whose currency differs from the account's currency is not converted for balance display; the form and CSV import always use the account's currency.
- **Transfers** subtract from the source and add to the destination. For cross-currency transfers, the destination receives `transferAmountMinor` (entered by the user) while the source loses `amountMinor`.
- `withAccountBalances(accounts, transactions)` attaches balances and related-transaction counts for cards and lists.
- `calculateTotalBalance(accounts, transactions, context)`:
  1. Excludes archived accounts.
  2. Groups balances by currency.
  3. Base-currency balances are added directly. Foreign balances are added only when the converter returns a value (direct, inverse, or base-cross rate). Currencies with no rate are returned in `unconverted` and are **never** added at face value.
- `calculateAccountActivity(account, transactions, range)` returns inflow, outflow, and net over a date range using the same rules (used in the account activity drawer for the last 30 days).

## 4. Income, expenses, refunds, and cash flow

Implemented in `summarizeCashFlow(transactions, range, context)` (`src/lib/calculations/transactions.ts`).

For non-transfer transactions inside the range, converted to the base currency:

```text
incomeMinor        = Σ amountMinor where type = income
grossExpensesMinor = Σ amountMinor where type = expense
refundsMinor       = Σ amountMinor where type = refund
expensesMinor      = grossExpensesMinor − refundsMinor          (net expenses)
netMinor           = incomeMinor − expensesMinor                (net cash flow)
savingsRate        = incomeMinor > 0 ? netMinor / incomeMinor × 100 : null
```

- **Transfers are skipped entirely** and never counted as income, expenses, or refunds.
- **Refunds reduce expenses**, not increase income. A refund may have a category (reducing that category's spend) or be uncategorised (still reducing total expenses).
- If a transaction's currency cannot be converted, it is counted in `unconvertedCount` and excluded from the monetary totals.
- `transactionCount` counts all non-transfer transactions in range (including unconverted ones).
- `percentChange(current, previous) = (current − previous) / |previous| × 100`, or `null` when previous is zero. Net cash-flow comparisons can produce `null` even with a comparable window (no previous activity).

## 5. Transfer handling

- A transfer has `type: "transfer"`, a source `accountId`, a destination `transferAccountId` (different from source), and `categoryId: null` (validated).
- Transfers affect account balances and the “transfers between own accounts” line in the cash-flow report (count and moved amount, in base currency) but are excluded from income, expenses, savings rate, budgets, category breakdowns, merchant analysis, and recurring expense analysis.
- Same-currency transfers automatically store `transferAmountMinor = amountMinor`. Cross-currency transfers require the received amount in the destination currency (validated in the form schema and repository).
- Net position is unchanged by transfers in the same currency; cross-currency transfers change reported converted totals only if the user-entered received amount differs from the converted source amount.

## 6. Category and merchant analysis

- `categoryBreakdown(transactions, range, context, categories)` groups expenses and refunds by category:
  - expenses add, refunds subtract → **net spend per category**;
  - categories are keyed by `categoryId`, with missing/unknown ids grouped under **Uncategorized**;
  - zero-net categories are omitted unless they contain unconverted rows;
  - `share = categoryNetSpend / Σ positive category net spends × 100`;
  - sorted by net spend descending.
- `merchantBreakdown` uses `merchant || description || "Unknown"` (case-insensitive grouping, first spelling kept), net of refunds, positive totals only, top `limit` (default 8), with share of the returned rows' total spend.
- `topSpendingWeekday` sums net expenses by weekday of the transaction date and returns the weekday with the largest positive total.

## 7. Time series

`buildSeries(transactions, range, context, granularity, weekStartsOn)` produces buckets for charts and reports:

| Granularity | Buckets | Label |
|---|---|---|
| `daily` | Every calendar day in range (cap 400) | `d MMM` |
| `weekly` | 7-day weeks starting from `startOfWeek(range.start, weekStartsOn)` (cap 400) | `d MMM` (bucket start) |
| `monthly` | Calendar months intersecting the range (cap 240) | `MMM yy` |

- Each bucket holds `incomeMinor`, `expenseMinor` (net of refunds), and `netMinor`.
- Buckets with no activity are kept with zero values so chart axes stay honest.
- Transaction → bucket index is computed by day difference, 7-day week difference, or month difference from the first bucket. Week starts follow the user's `firstDayOfWeek` preference.

## 8. Budgets

Implemented in `src/lib/calculations/budgets.ts`.

### Window resolution (`getBudgetWindow(budget, referenceDate)`)

| Period | Window | Active when |
|---|---|---|
| `monthly` | First → last day of the reference date's calendar month | The window's month end is not before `startDate`; if `endDate` is set, the reference date must not be after it |
| `weekly` | `startDate + 7·k` → `+6 days` where `k = ⌊daysBetween(startDate, reference) / 7⌋` | `reference ≥ startDate`; if `endDate` is set, window start ≤ endDate |
| `custom` | `startDate` → `endDate` (endDate defaults to startDate) | reference within range |

If no window is active, the budget status is `inactive`.

`getPreviousBudgetWindow` returns the previous calendar month (monthly), the previous 7-day block (weekly), or `precedingRange` (custom).

### Spending and status (`calculateBudgetProgress`)

```text
eligible(tx)   = type ∈ {expense, refund} AND date ∈ window
                 AND (categoryId = null for overall budgets OR tx.categoryId = budget.categoryId)
converted(tx)  = tx.currency = budget.currency ? amountMinor : convert(tx.amountMinor, tx.currency, budget.currency)
spentMinor     = Σ expanded (expense) − Σ expanded (refund)
remainingMinor = amountMinor − spentMinor
percentUsed    = amountMinor > 0 ? spentMinor / amountMinor × 100 : null

status = spentMinor > amountMinor                       → "exceeded"
         percentUsed ≥ warningThreshold (and not above) → "warning"
         otherwise                                      → "on-track"
```

- Income and transfers never count toward budgets.
- Transactions that cannot be converted to the budget currency are excluded and reported in `unconvertedCount`.
- `hasSpending = spentMinor > 0`; cards with no spending show an explicit “No spending in this period yet” message instead of a misleading progress bar.
- A zero limit yields `percentUsed: null` (no division by zero).

### Suggestions (`buildBudgetRecommendations`)

Only two deterministic cases are emitted:

1. Budget status is `exceeded` → “<name> is over its limit”.
2. Spending in the previous comparable window is positive, current spending is higher, and the increase is at least **15 %** → “<name> spending is up N%”.

No suggestion is produced without a previous-period baseline.

## 9. Savings goals

Implemented in `src/lib/calculations/goals.ts` and `src/lib/repositories/goals.ts`.

For a goal and all contributions with `contribution.goalId = goal.id`:

```text
savedMinor        = Σ contribution.amountMinor
targetMinor       = max(0, goal.targetAmountMinor)
remainingMinor    = max(0, targetMinor − savedMinor)
progressPercent   = targetMinor > 0 ? savedMinor / targetMinor × 100
                    : (savedMinor > 0 ? 100 : 0)
barPercent        = clamp(progressPercent, 0, 100)
isComplete        = targetMinor > 0 AND savedMinor ≥ targetMinor
effectiveStatus   = isComplete ? "completed" : goal.status
```

Target-date maths (when `targetDate` is valid):

```text
daysLeft = calendarDaysBetween(targetDate, today)
if daysLeft < 0 and remainingMinor > 0:  isTargetOverdue = true; requiredMonthlyMinor = null
if daysLeft ≥ 0:
    monthsRemaining       = max(daysLeft / 30.4375, 1 / 30.4375)
    requiredMonthlyMinor  = remainingMinor > 0 ? ceil(remainingMinor / monthsRemaining) : 0
estimatedCompletionDate:
    remainingMinor ≤ 0                → today
    monthlyContributionMinor > 0      → today + ceil(remainingMinor / monthlyContributionMinor) months
    otherwise                         → null
```

- Contributions are summed in the goal's currency. The goal currency is locked once a contribution exists; archived goals reject new contributions.
- Contribution entries do not create account transactions or change account balances — they are a separate ledger (the UI states this next to the forms). Users who want account balances to move should record a transfer first.
- Repository transitions:
  - `addContribution`: validates a positive amount and ISO date; after inserting, if saved ≥ target and status is `active`, sets status `completed` and creates a `savings-milestone` notification once (`dedupeKey: goal-complete:<goalId>`).
  - `deleteContribution`: removes the entry; if the goal was `completed` and the remaining saved total is below target, resets status to `active`.
  - `deleteGoal`: deletes the goal and all its contributions in one transaction.
- `summarizeGoals` computes totals across non-archived goals (converted to base currency for the page-level summary; rows without a rate are excluded from that converted total and counted).

## 10. Recurring payments

Implemented in `src/lib/calculations/recurring.ts` and `src/lib/repositories/recurring.ts`.

### Anchored schedule

Every schedule is anchored to `startDate`. The occurrence at index `n` (0 = start) is:

| Frequency | Occurrence `n` |
|---|---|
| `weekly` | `startDate + 7n days` |
| `biweekly` | `startDate + 14n days` |
| `monthly` | `addMonths(startDate, n)` |
| `bimonthly` | `addMonths(startDate, 2n)` |
| `quarterly` | `addMonths(startDate, 3n)` |
| `yearly` | `addMonths(startDate, 12n)` |
| `custom` | `startDate + interval·n days` (`interval ≥ 1`) |

Because each occurrence is computed from the anchor, a bill starting on 31 January lands on 28 February, then **returns to 31 March** (and 29 February in leap years) rather than drifting to the 28th.

- `firstOccurrenceOnOrAfter(rule, date)`: estimates the starting index from the elapsed days, then scans forward until an occurrence is ≥ `date`; returns `null` when that occurrence is after `endDate`. Used when creating/updating/reactivating schedules.
- `advanceDueDate(rule, recordedDate)`: first occurrence strictly after `recordedDate`; `null` if beyond `endDate` (the schedule then becomes `cancelled`).
- `occurrencesInRange(rule, range)`: all scheduled dates inside a range (honouring start/end), capped for safety; used by the calendar.
- `expandRecurringForCalendar(rules, range)`: active rules only, skipping occurrences before the stored `nextDueDate` (already-recorded past occurrences are not projected).

### Status classification

```text
daysUntil = calendarDaysBetween(today, dueDate)
daysUntil < 0                    → "overdue"
daysUntil = 0                    → "due-today"
0 < daysUntil ≤ reminderDaysBefore → "due-soon"
otherwise                        → "upcoming"
```

`getUpcomingPayments(rules, today, withinDays)` returns active rules whose `nextDueDate` is within `today + withinDays` (and not past `endDate`), sorted by due date. **Overdue payments are always included**, even with `withinDays = 0`.

### Monthly and yearly equivalents

Average calendar lengths are used (365.25 days per year):

| Frequency | Days per step |
|---|---|
| weekly | 7 |
| biweekly | 14 |
| monthly | 365.25 / 12 = 30.4375 |
| bimonthly | 365.25 / 6 = 60.875 |
| quarterly | 365.25 / 4 = 91.3125 |
| yearly | 365.25 |
| custom | `max(1, interval)` |

```text
monthlyEquivalentMinor = round(amountMinor × (365.25 / daysPerStep) / 12)
yearlyEquivalentMinor  = round(amountMinor × (365.25 / daysPerStep))
```

Examples used in tests: `700.00` weekly → `৳3,652.50`/year and `৳3,043.75`/month equivalent; `1,000.00` biweekly → `৳2,174.11`/month; `3,000.00` quarterly → `৳1,000.00`/month; `5,800.00` yearly → `৳483.33`/month. The subscription calculator converts these equivalents to the base currency and sums only user-ticked items as a planning estimate.

### Recording a payment

`recordRecurringPayment(ruleId, { date?, accountId?, amountMinor? })` runs in one Dexie transaction:

1. Rule must exist and not be `cancelled`. If `options.date` is given and earlier than `startDate`, it is rejected.
2. **Duplicate guard:** if any transaction with this `recurringRuleId` already exists on the same date, the call throws `INVALID_STATE`.
3. Account must exist and be active.
4. Creates a transaction: `type = rule.type`, `amount = options.amountMinor ?? rule.amountMinor`, `currency = rule.currency`, `categoryId = rule.categoryId`, `date = options.date ?? today`, `source = "recurring"`, `recurringRuleId = rule.id`, `tags = ["recurring"]`, description/merchant = rule name.
5. Advances the schedule using `settledThrough = max(date, rule.nextDueDate)`: recording early settles the upcoming occurrence; recording late settles through the payment date. If there is no next occurrence, `nextDueDate` stays and status becomes `cancelled`.

Nothing in the app posts recurring payments automatically; the dashboard, recurring list, and calendar each provide an explicit Record / Mark paid button.

### Status changes

- Setting `paused` or `cancelled` only changes status; `nextDueDate` is preserved (paused) or ignored (cancelled).
- Setting `active` recomputes `nextDueDate = firstOccurrenceOnOrAfter(rule, today)`; if the schedule has ended, `INVALID_STATE` is thrown with a message to edit the end date.
- Editing schedule fields that affect occurrence dates recomputes `nextDueDate` from today.
- Deleting a schedule detaches history by nulling `recurringRuleId` on linked transactions, then deletes the rule.

## 11. Currency conversion

Implemented in `src/lib/calculations/currency.ts`.

- `buildConverter(rates)` creates a lookup table that stores both directions (`A>B = rate`, `B>A = 1/rate`) for every stored pair. When duplicate pairs exist, later entries win (the repository keeps at most one direction per pair).
- `convert(amountMinor, from, to)`: returns the amount unchanged when `from = to`; otherwise multiplies by the direct or inverse rate and rounds to the nearest minor unit (`Math.round`); returns `null` when no rate exists.
- `buildCrossConverter(rates, baseCurrency)` additionally converts `from → base → to` when no direct/inverse rate exists.
- `createConversionContext(rates, baseCurrency)` exposes `{ baseCurrency, convert, toBase }`, used by dashboards, budgets, reports, insights, and the forecast.
- **No live rates, no rate history, no invented values.** If a foreign transaction cannot be converted, totals exclude it and the UI reports how many rows were affected. Settings → Regional lists existing rates with inverse previews and allows deleting them.

## 12. Insights, forecast, and anomaly detection

Implemented in `src/lib/insights/engine.ts`. All functions are deterministic and operate on the workspace snapshot plus a reference date.

### `buildInsights(data, range, now)`

Possible insights (ordered critical → warning → positive → neutral, capped at 8):

| Id prefix | Condition | Severity |
|---|---|---|
| `cashflow-negative` | Income > 0 and net cash flow < 0 in the period | warning |
| `savings-rate` | Income > 0 and savings rate ≥ 10 % | positive |
| `category-change-<id>` | Category with previous period spend > 0, change ≥ 10 % and absolute delta ≥ 50,000 minor units (৳500); top 2 by absolute delta | warning if up, positive if down |
| `budget-<id>-<window>` | Budget in warning or exceeded status (top 2 by usage) | warning / critical |
| `recurring-week` | 1+ active schedules due within 7 days | neutral |
| `recurring-overdue` | 1+ active schedules overdue | warning |
| `largest-category-<id>` | Highest positive category net spend | neutral |
| `top-weekday` | Weekday with the highest net expenses | neutral |
| `savings-trend` | Contributions in range and previous range both > 0 and change ≥ 5 % | positive if up, neutral if down |
| `goal-close-<id>` | Active goal at ≥ 80 % funded | positive |

Every insight carries a `reason` string with the formula and the figures used. Category-change insights are suppressed when the previous window has no activity; an empty workspace produces no insights.

### `buildMonthForecast(data, now)`

Projection for the calendar month containing `now`:

```text
actualIncomeMinor / actualExpensesMinor  = cash flow from month start through today (transfers excluded, base currency)
scheduledIncomeMinor / scheduledExpensesMinor
    = Σ active recurring rules' occurrences between tomorrow and month end
variableAverageDailyMinor
    = average daily non-recurring net expenses over the tracked window in the last 90 days
      (transactions with recurringRuleId are excluded so scheduled bills are not counted twice)
projectedVariableMinor    = hasEnoughHistory (≥ 14 tracked days) ? variableAverageDailyMinor × remainingDays : 0
projectedIncomeMinor      = actualIncomeMinor + scheduledIncomeMinor
projectedExpensesMinor    = actualExpensesMinor + scheduledExpensesMinor + projectedVariableMinor
projectedNetMinor         = projectedIncomeMinor − projectedExpensesMinor
```

The forecast returns its assumptions as text (date covered, schedule source, variable-spend rate, exclusions and the estimate disclaimer) and the UI labels it “Estimate”.

### `detectSpendingAnomalies(data, now)`

Robust outlier detection over the last 30 days, using a 180-day lookback:

1. Group expenses by category (converted to base currency).
2. A category is eligible only with **≥ 6 expenses dated before the recent 30-day window**.
3. Compute the baseline median and MAD (median absolute deviation).
4. Threshold = `max(median × 2.5, median + 3 × 1.4826 × MAD)`.
5. Flag recent expenses above the threshold; ratio = amount ÷ median; return the top 5 by ratio with a reason string.

Ordinary variation around the median is never flagged, and categories without enough history are not judged.

## 13. Notifications generator

`buildGeneratedNotifications(data, now)` (`src/lib/notifications/engine.ts`) produces drafts respecting notification preferences:

- Budgets in `warning` → `budget-warning`; `exceeded` → `budget-exceeded` (dedupe key includes the budget id and window key, e.g. `budget-warning:<id>:M:2026-12`).
- Active recurring payments due within `reminderDaysBefore` (including overdue): subscriptions (category `cat-subscriptions`) create `subscription` alerts when `subscriptionReminders` is on; other schedules create `bill-due` alerts when `upcomingBills` is on (expected income uses the same type).
- Active incomplete goals with a target date within the next 0–30 days and `savingsReminders` enabled.
- `addNotification` skips any draft whose `dedupeKey` already exists, so alerts never repeat for the same period or due date.

## 14. Edge cases explicitly handled

| Case | Behaviour |
|---|---|
| Zero income | `savingsRate = null`; UI explains a rate needs income |
| Zero spending in a budget window | `hasSpending = false`, percent 0, status on-track, explicit “No spending yet” note |
| Zero/negative budget limit | Schema rejects non-positive limits; zero limit yields `percentUsed: null` |
| Refund larger than category spending | Category net spend can be negative; excluded from positive shares; total net expenses can go negative |
| Missing category / deleted category | Transactions show as Uncategorized; category breakdown groups unknown ids under Uncategorized |
| Transfers in budgets | Never counted (only `expense`/`refund` types are eligible) |
| Cross-currency transfer | Requires `transferAmountMinor`; destination balance uses received amount |
| Currency without rate | Excluded from converted totals, counted in `unconvertedCount`; shown separately for balances |
| Leap years & month ends | Anchored `addMonths` produces 29 Feb for leap years and returns to the 31st afterwards; period presets use date-fns month boundaries |
| Goal with invalid/expired target date | `isTargetOverdue` if past and remaining > 0; required monthly is `null` instead of dividing by zero |
| Goal target zero | `progressPercent` 0 (or 100 if saved > 0); `isComplete` false because target > 0 is required |
| Zero denominators | Savings rate, budget percentage, percentages of zero totals, forecast with no history, and goal months all guard against division by zero |
| Duplicate recurring record | Same `recurringRuleId` on the same date is rejected with `INVALID_STATE` |
| Large/small amounts | Integer minor units avoid float drift; parser rejects malformed input; form validates > 0 |
| Invalid backup | Zod validation rejects with an `INVALID_BACKUP` message naming the offending path; existing data untouched |
| Date format ambiguity in CSV | Never guessed — explicit user choice required |
