# CSV import and export

PocketLedger treats a bank statement as untrusted input that must be understood before it becomes ledger data. The import is a seven-step wizard in `src/features/transactions/csv-import-wizard.tsx` built on pure modules in `src/lib/csv/`:

| Module | Responsibility |
|---|---|
| `parse.ts` | File validation, reading, PapaParse wrapper, parse warnings/errors |
| `mapping.ts` | Field definitions, header heuristics, mapping validation, sample statement |
| `normalize.ts` | Date-format detection & strict parsing, row normalisation, refund detection, fingerprinting, duplicate detection, transaction building, error-report rows |
| `export.ts` | Transaction CSV, monthly summary CSV, error-report CSV |
| `import-service.ts` | Atomic persistence via Dexie with notifications |

Nothing is uploaded anywhere: the file is read with `FileReader` in the browser and written to IndexedDB only when you confirm.

## 1. Wizard steps

| Step | What the user sees | What happens |
|---|---|---|
| **1. Upload** | File picker + “Download sample CSV” (sample statement in `mapping.ts`) | `readCsvFile` validates and reads the file; `parseCsvText` parses it; mapping is auto-suggested; move to preview |
| **2. Preview** | File name/size, data row count, column count, delimiter, parse issues, warnings, first 5 raw rows | Parser errors and warnings are listed; the user can pick another file |
| **3. Map columns** | Target account, date format (with detection hint), nine mapping selects | Mapping is validated; continue is disabled until valid; the date format must be chosen when ambiguous |
| **4. Review** | Valid / duplicate / invalid / importing counts, duplicate strategy, invalid-row list, normalised preview (first 12 rows) with status pills, “Download issue report (CSV)” | Rows are normalised and duplicates detected; the user decides how duplicates are handled |
| **5. Import** | Button “Import N transactions” | `runImport` writes valid rows and a notification atomically |
| **6. Result** | Imported / skipped / duplicate / invalid counts, row-level issues, download error report, “Import another file” | Summary of the completed import |

The wizard state lives inside the dialog, and Radix unmounts the dialog body on close so each open starts clean. Upload → mapping → review can be stepped back and forth. File-level validation errors and repository errors appear in a red alert region; issues that belong to individual rows are collected and never abort the valid rows.

## 2. File validation

`validateCsvFile(file)` checks before reading:

- **Extension/MIME:** file name must end with `.csv` or MIME be `text/csv` / `application/vnd.ms-excel`; otherwise `IMPORT_FAILED`: “Choose a .csv file. Other spreadsheet formats are not supported.”
- **Empty file:** size 0 → “That file is empty.”
- **Size limit:** > **2 MB** (`MAX_CSV_BYTES = 2 * 1024 * 1024`) → error quoting the actual size and the limit.
- **Read errors:** `FileReader.onerror` produces a friendly error.
- **BOM:** a leading UTF-8 BOM (`\uFEFF`) is stripped.
- **Whitespace-only files** are rejected (“That file has no rows.”).
- **Row limit:** more than **5,000 data rows** (`MAX_CSV_ROWS`) throws with the row count and limit.
- **Header row:** no column headers → “No column headers were found on the first row.” A single-column file or blank header names produce warnings rather than errors.

## 3. Parsing (`parseCsvText`)

PapaParse configuration: `header: true`, `skipEmptyLines: "greedy"`, `transformHeader: trim`. Delimiter detection is automatic (comma, semicolon, etc. — reported in the preview). Quoted fields, embedded commas, and quoted newlines follow normal CSV rules. Empty rows are dropped; rows with at least one non-empty cell are kept.

Output:

```ts
interface ParsedCsv {
  headers: string[];              // trimmed, non-empty headers
  rows: Record<string, string>[]; // trimmed values keyed by header
  delimiter: string;
  errors: string[];               // Papa parse errors, prefixed with row numbers where available
  warnings: string[];             // one-column files, blank or duplicate headers
}
```

## 4. Column mapping (`mapping.ts`)

Targets (all optional except the combinations enforced by `validateMapping`):

| Target | Label | Notes |
|---|---|---|
| `date` | Date | Required |
| `description` | Description | Required unless `merchant` is mapped |
| `merchant` | Merchant / payee | Falls back to description when unmapped |
| `amount` | Amount | Single **signed** column: negative = money out, positive = money in. Mutually exclusive with debit/credit |
| `debit` | Debit (money out) | Alternative to a signed amount column |
| `credit` | Credit (money in) | Alternative to a signed amount column |
| `category` | Category | Matched to existing categories of the matching direction by name; never creates categories |
| `account` | Account | Kept as a note on the transaction; the import still targets the single chosen account |
| `currency` | Currency | Three-letter code; falls back to the chosen account's currency |

**Auto-suggestion** (`suggestMapping`) normalises headers (lowercase, strip non-alphanumerics) and applies ordered rules so specific columns claim headers before general ones:

- Date headers: `date`, `transactiondate`, `postingdate`, `valuedate`, … or any containing `date`.
- Debit before credit before amount, excluding headers that mention date/balance/description/narration/card/number.
- Category, merchant (payee, vendor, beneficiary, counterparty, name), description (narration, details, particulars, memo, remarks, notes, reference), account (excluding date/amount/type), currency (ccy).
- Each header is assigned at most once. Every suggestion is editable in the wizard.

**Validation** (`validateMapping`): requires a date mapping, a description **or** merchant mapping, and either an amount column **or** debit/credit columns. Mapping both a signed amount and debit/credit is rejected with “Use either the signed Amount column or Debit/Credit columns, not both.”

## 5. Date normalisation

Supported formats (`CSV_DATE_FORMATS`):

| Format | Example label shown to users |
|---|---|
| `yyyy-MM-dd` | 2026-01-31 (ISO) |
| `dd/MM/yyyy` | 31/01/2026 (day/month/year) |
| `MM/dd/yyyy` | 01/31/2026 (month/day/year) |
| `dd-MM-yyyy` | 31-01-2026 (day-month-year) |
| `dd MMM yyyy` | 31 Jan 2026 |
| `MMM d, yyyy` | Jan 31, 2026 |
| `yyyy/MM/dd` | 2026/01/31 (ISO with slashes) |

- **Strict parsing** (`parseCsvDate`) uses date-fns `parse` with the explicit format and verifies the result round-trips to the same calendar day; overflow dates such as 31/02/2026 and 2026-13-01 are rejected.
- **Detection** (`detectDateFormat`) tests every supported format against every non-empty sample value (first 120 rows). A format is a candidate only if it parses **all** samples.
  - 0 candidates → no recommendation; the user must choose a format manually.
  - 1 candidate → auto-selected and recommended (still changeable).
  - More than 1 candidate (e.g. `03/04/2026`) → **ambiguous**. `recommended` is `null`, the wizard shows “Dates like 03/04/2026 could be 3 April or 4 March. Pick the format your bank uses — nothing is guessed.”, continuing is disabled until the user picks a format, and the select shows a placeholder.
- Changing the mapped Date column resets any manual format choice so detection runs again.

## 6. Row normalisation

`normalizeRows(rows, mapping, { dateFormat, defaultCurrency, existingCategories })` returns one `NormalizedRow` per data row with `rowNumber = index + 2` (header = row 1):

1. **Date** — missing → “Date is missing.”; unparsable with the chosen format → `Date “…” does not match the selected format (…)`.
2. **Wording** — `description = description || merchant`, `merchant = merchant || description`; if both empty → “Description is missing.”
3. **Amount and direction**
   - Signed `amount`: parsed with `parseAmountInput` (handles `৳1,250.50`, `-320`, `(1,200.25)`, `1.234,56`). Negative → debit (expense); positive → credit. Zero or unparsable → error (`Amount is zero.` / `Amount “…” is not a number.`).
   - Separate `debit` / `credit`: only one may be filled per row (“Both debit and credit have values; expected only one per row.”); both empty → “Both debit and credit are empty.”
   - **Direction mapping:** debit → `expense`; credit → `refund` when the description matches `\b(refund|reversal|reversed|cashback|chargeback)\b` (case-insensitive), otherwise `income`.
4. **Currency** — an uppercase code outside the supported list produces `Currency “XYZ” is not supported.`; missing or invalid values fall back to the chosen account's currency (the row with an invalid code keeps the error and will be skipped).
5. **Category** — mapped category name is matched case-insensitively against existing categories of the row's direction (exact or substring match). Unknown names stay on the draft for display but `categoryId` is `null`; **categories are never auto-created by import**.
6. **Account label** — stored in the transaction notes as `Imported account label: …`.

`buildImportTransactions(rows, flags, { accountId, strategy, selection, batchId })` then builds `Transaction` entities: new `txn_…` id, `source: "import"`, `tags: ["imported"]`, `importBatchId`, `categoryId`, `accountId`, `currency`, `date`, `type`, and timestamps. Rows with errors or non-positive amount/date go to `invalidRows`.

## 7. Duplicate detection

Fingerprint (`rowFingerprint`):

```text
date | amountMinor | direction (expense | credit) | normalised(merchant + " " + description)
```

Normalisation lowercases, applies Unicode NFKD accent stripping, removes punctuation, and collapses whitespace; refunds are normalised to the `credit` direction so a refunded credit and an income credit of the same amount/wording/date on the same day are both flagged.

`detectDuplicates(rows, existingTransactions, accountId)` flags:

- **existing** — same fingerprint as a non-transfer transaction already on the target account;
- **in-file** — same fingerprint as an earlier valid row in the same file (message names the earlier row number).

Flags carry a message such as “Same date, amount, direction, and wording as an existing transaction on this account.” Transactions on *other* accounts do not count.

### Duplicate strategies

| Strategy | Behaviour |
|---|---|
| **Skip duplicates** (default) | Duplicate rows are counted as skipped and not imported |
| **Choose each one** | Duplicate rows are listed with checkboxes (`Import row N anyway`); ticked rows are imported, others skipped |
| **Import everything** | Every valid row is imported, including flagged duplicates |

The wizard shows the live “Importing N transactions” count for the current decision; the button is disabled when the count is zero, with a hint explaining why.

## 8. Atomic import (`runImport`)

`src/lib/csv/import-service.ts`:

1. Verifies the target account exists and is not archived.
2. Generates a batch id (`imp_…`) and builds transactions via `buildImportTransactions`.
3. If there are valid transactions, opens **one Dexie transaction** over `transactions` and `notifications`:
   - `bulkAddTransactions` validates every transaction with `transactionSchema` (Zod) before `bulkAdd`;
   - adds an `import-success` notification describing imported/skipped/invalid counts.
4. On any failure it attempts to record an `import-failed` notification (“Nothing was imported. Your existing transactions were not changed.”) and rethrows, so nothing partial is persisted.
5. Returns `ImportResult { batchId, totalRows, imported, skippedDuplicates, duplicateRows, invalidRows, errors }`.

The result step shows the counts; invalid rows are listed, and the user can download the error report. An import with zero valid rows adds no notification (the result screen explains that only duplicates were found).

## 9. Error reports

`buildErrorReportRows(invalidRows, duplicateRows)` produces `{ rowNumber, message, raw }` entries; `errorReportToCsv` converts them to CSV with columns `Row, Issue, …every raw column found in the rows`. The download is named `pocketledger-import-issues-YYYY-MM-DD.csv`.

- On the **review** step the report contains the invalid rows and all duplicate flags (existing and in-file), with the message explaining each.
- On the **result** step it contains the invalid rows and duplicate flags actually recorded by `runImport`.

## 10. Exports

All exports are generated in memory and downloaded with `downloadTextFile` (no server).

| Export | Where | Function | Columns / content |
|---|---|---|---|
| Transactions (CSV) | Transactions page → Export → All filtered / Selected; Settings → Data → All transactions | `transactionsToCsv(transactions, lookups)` | `Date, Type, Description, Merchant, Category, Account, Amount, Currency, Tags, Notes, Source`; amounts signed relative to the source account (`expense` and `transfer` negative, `income`/`refund` positive); transfers show `From → To` in the Account column. The signed layout re-imports cleanly with the signed-amount mapping |
| Monthly summary (CSV) | Transactions page and Settings → Data | `buildMonthlySummary` → `monthlySummaryToCsv` | `Month (YYYY-MM), Currency, Income, Expenses, "Net cash flow"` in the base currency using the same exclusion rules (no transfers, refunds netted) |
| Import issue report (CSV) | CSV wizard review/result | `errorReportToCsv` | `Row, Issue` plus raw row columns |

Exports contain only the rows you choose; nothing leaves the browser.

## 11. Known limits and edge cases

- **One file at a time**, `.csv` only; XLSX, OFX, QIF, PDF, and multi-sheet workbooks are not supported.
- **≤ 2 MB and ≤ 5,000 rows** per import; larger statements must be split.
- **Single destination account per file.** An “Account” column is mapped but retained only as a note; imported rows are attached to the chosen account.
- **Category creation is manual.** Unknown category names are shown but left uncategorized so the importer never silently creates taxonomy.
- **Refund detection is keyword-based** on credit rows; other credits become income (or expense if negative). There is no automatic linking to an original purchase.
- **Duplicate detection is a heuristic**, not identity: same date + amount + direction + normalised wording. Different wording or a one-day date difference is not flagged, and identical legitimate same-day purchases can be flagged (the user can import them anyway).
- **Date detection** requires all sampled dates to parse with one format; mixed-format columns are not handled and will require cleanup outside the app.
- **Currency support** is limited to the seven listed currencies; other ISO codes are reported as unsupported.
- **No cross-browser encoding detection:** files are read as UTF-8; legacy single-byte encodings may mangle non-ASCII characters.
