import { format, isValid, parse } from "date-fns";
import { CURRENCIES, type Category, type CurrencyCode, type Transaction, type TransactionType } from "@/types/domain";
import { parseAmountInput } from "@/lib/formatting/money";
import { toIsoDate } from "@/lib/formatting/date";
import { normalizeSearch, newId, nowIso } from "@/lib/utils";
import type { ColumnMapping } from "@/lib/csv/mapping";

export const CSV_DATE_FORMATS = [
  "yyyy-MM-dd",
  "dd/MM/yyyy",
  "MM/dd/yyyy",
  "dd-MM-yyyy",
  "dd MMM yyyy",
  "MMM d, yyyy",
  "yyyy/MM/dd",
] as const;

export type CsvDateFormat = (typeof CSV_DATE_FORMATS)[number];

export const CSV_DATE_FORMAT_LABELS: Record<CsvDateFormat, string> = {
  "yyyy-MM-dd": "2026-01-31 (ISO)",
  "dd/MM/yyyy": "31/01/2026 (day/month/year)",
  "MM/dd/yyyy": "01/31/2026 (month/day/year)",
  "dd-MM-yyyy": "31-01-2026 (day-month-year)",
  "dd MMM yyyy": "31 Jan 2026",
  "MMM d, yyyy": "Jan 31, 2026",
  "yyyy/MM/dd": "2026/01/31 (ISO with slashes)",
};

/** Strictly parses one date with an explicit format; rejects overflow like 31/02. */
export function parseCsvDate(raw: string, dateFormat: CsvDateFormat): string | null {
  const value = raw.trim();
  if (!value) return null;
  const parsed = parse(value, dateFormat, new Date(2020, 0, 1));
  if (!isValid(parsed)) return null;
  const roundTrip = format(parsed, dateFormat);
  // Allow "5 Jan 2026" to match "05 Jan 2026" by comparing a normalized re-parse.
  const reparsed = parse(roundTrip, dateFormat, new Date(2020, 0, 1));
  const parsedAgain = parse(value, dateFormat, new Date(2020, 0, 1));
  if (!isValid(reparsed) || !isValid(parsedAgain)) return null;
  if (toIsoDate(reparsed) !== toIsoDate(parsedAgain)) return null;
  return toIsoDate(parsedAgain);
}

export interface DateFormatDetection {
  candidates: CsvDateFormat[];
  ambiguous: boolean;
  recommended: CsvDateFormat | null;
}

/**
 * Checks every non-empty sample against every supported format. A format is a
 * candidate only if it parses all samples. When more than one candidate fits
 * (e.g. 03/04/2026), `ambiguous` is true and the caller must ask the user.
 */
export function detectDateFormat(samples: string[]): DateFormatDetection {
  const values = samples.map((value) => value.trim()).filter(Boolean).slice(0, 120);
  if (values.length === 0) return { candidates: [], ambiguous: false, recommended: null };

  const candidates = CSV_DATE_FORMATS.filter((candidate) =>
    values.every((value) => parseCsvDate(value, candidate) !== null),
  );

  if (candidates.length === 0) return { candidates, ambiguous: false, recommended: null };
  if (candidates.length === 1) return { candidates, ambiguous: false, recommended: candidates[0] };

  const ambiguous = candidates.length > 1;
  return { candidates, ambiguous, recommended: null };
}

export type NormalizedRowType = Extract<TransactionType, "expense" | "income" | "refund">;

export interface NormalizedRow {
  rowNumber: number;
  date: string;
  description: string;
  merchant: string;
  amountMinor: number;
  type: NormalizedRowType;
  currency: CurrencyCode | null;
  categoryName: string | null;
  categoryId: string | null;
  accountLabel: string | null;
  errors: string[];
  raw: Record<string, string>;
}

export interface NormalizeOptions {
  dateFormat: CsvDateFormat;
  defaultCurrency: CurrencyCode;
  existingCategories: Category[];
}

const REFUND_PATTERN = /\b(refund|reversal|reversed|cashback|chargeback)\b/i;

function resolveCategory(
  name: string | null,
  type: NormalizedRowType,
  categories: Category[],
): { categoryId: string | null; categoryName: string | null } {
  if (!name) return { categoryId: null, categoryName: null };
  const wanted = normalizeSearch(name);
  const direction = type === "income" ? "income" : "expense";
  const match = categories.find(
    (category) => category.type === direction && (normalizeSearch(category.name) === wanted || normalizeSearch(category.name).includes(wanted)),
  );
  return match ? { categoryId: match.id, categoryName: match.name } : { categoryId: null, categoryName: name };
}

/**
 * Converts raw CSV rows into validated transaction drafts. Rows that cannot
 * be interpreted are kept with `errors` populated so the wizard can show them
 * and export an error report instead of dropping data silently.
 */
export function normalizeRows(
  rows: Record<string, string>[],
  mapping: ColumnMapping,
  options: NormalizeOptions,
): NormalizedRow[] {
  const { dateFormat, defaultCurrency, existingCategories } = options;

  return rows.map((raw, index) => {
    const rowNumber = index + 2; // +1 header, +1 for 1-based row numbers
    const errors: string[] = [];
    const read = (column?: string) => (column ? (raw[column] ?? "").trim() : "");

    const rawDate = read(mapping.date);
    const date = rawDate ? parseCsvDate(rawDate, dateFormat) : null;
    if (!rawDate) errors.push("Date is missing.");
    else if (!date) errors.push(`Date “${rawDate}” does not match the selected format (${CSV_DATE_FORMAT_LABELS[dateFormat]}).`);

    const descriptionRaw = read(mapping.description);
    const merchantRaw = read(mapping.merchant);
    const description = descriptionRaw || merchantRaw;
    const merchant = merchantRaw || descriptionRaw;
    if (!description) errors.push("Description is missing.");

    let amountMinor: number | null = null;
    let flow: "debit" | "credit" | null = null;

    if (mapping.amount) {
      const rawAmount = read(mapping.amount);
      if (!rawAmount) {
        errors.push("Amount is missing.");
      } else {
        const parsed = parseAmountInput(rawAmount);
        if (parsed === null) errors.push(`Amount “${rawAmount}” is not a number.`);
        else if (parsed === 0) errors.push("Amount is zero.");
        else {
          amountMinor = Math.abs(parsed);
          flow = parsed < 0 ? "debit" : "credit";
        }
      }
    } else {
      const rawDebit = read(mapping.debit);
      const rawCredit = read(mapping.credit);
      if (!rawDebit && !rawCredit) {
        errors.push("Both debit and credit are empty.");
      } else if (rawDebit && rawCredit) {
        errors.push("Both debit and credit have values; expected only one per row.");
      } else if (rawDebit) {
        const parsed = parseAmountInput(rawDebit);
        if (parsed === null || parsed === 0) errors.push(`Debit “${rawDebit}” is not a non-zero number.`);
        else {
          amountMinor = Math.abs(parsed);
          flow = "debit";
        }
      } else {
        const parsed = parseAmountInput(rawCredit);
        if (parsed === null || parsed === 0) errors.push(`Credit “${rawCredit}” is not a non-zero number.`);
        else {
          amountMinor = Math.abs(parsed);
          flow = "credit";
        }
      }
    }

    let type: NormalizedRowType = "expense";
    if (flow === "credit") type = REFUND_PATTERN.test(description) ? "refund" : "income";

    const rawCurrency = read(mapping.currency).toUpperCase();
    const currency = (CURRENCIES as readonly string[]).includes(rawCurrency) ? (rawCurrency as CurrencyCode) : null;
    if (rawCurrency && !currency) errors.push(`Currency “${rawCurrency}” is not supported.`);

    // Unknown category names are kept on the draft for display but never create new categories.
    const category = resolveCategory(read(mapping.category) || null, type, existingCategories);

    return {
      rowNumber,
      date: date ?? "",
      description: description || "(No description)",
      merchant: merchant || "(No merchant)",
      amountMinor: amountMinor ?? 0,
      type,
      currency: currency ?? defaultCurrency,
      categoryName: category.categoryName,
      categoryId: category.categoryId,
      accountLabel: read(mapping.account) || null,
      errors,
      raw,
    };
  });
}

/** Stable identity used for duplicate detection across files and within one file. */
export function rowFingerprint(row: {
  date: string;
  amountMinor: number;
  type: string;
  description: string;
  merchant: string;
}): string {
  const text = normalizeSearch(`${row.merchant} ${row.description}`).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  return `${row.date}|${row.amountMinor}|${row.type === "refund" ? "credit" : row.type}|${text}`;
}

export interface DuplicateFlag {
  rowNumber: number;
  kind: "existing" | "in-file";
  message: string;
}

/**
 * Flags rows that look like duplicates of an existing transaction on the same
 * account (same date, amount, direction, and normalized wording) or repeat an
 * earlier row in the same file.
 */
export function detectDuplicates(
  rows: NormalizedRow[],
  existingTransactions: Transaction[],
  accountId: string,
): DuplicateFlag[] {
  const flags: DuplicateFlag[] = [];
  const existingByFingerprint = new Map<string, Transaction>();
  for (const tx of existingTransactions) {
    if (tx.accountId !== accountId || tx.type === "transfer") continue;
    const key = rowFingerprint({
      date: tx.date,
      amountMinor: tx.amountMinor,
      type: tx.type,
      description: tx.description,
      merchant: tx.merchant,
    });
    if (!existingByFingerprint.has(key)) existingByFingerprint.set(key, tx);
  }

  const seenInFile = new Map<string, number>();
  for (const row of rows) {
    if (row.errors.length > 0) continue;
    const key = rowFingerprint(row);
    const existing = existingByFingerprint.get(key);
    if (existing) {
      flags.push({
        rowNumber: row.rowNumber,
        kind: "existing",
        message: `Same date, amount, direction, and wording as an existing transaction on this account.`,
      });
    } else if (seenInFile.has(key)) {
      flags.push({
        rowNumber: row.rowNumber,
        kind: "in-file",
        message: `Repeats row ${seenInFile.get(key)} in this file.`,
      });
    }
    if (!seenInFile.has(key)) seenInFile.set(key, row.rowNumber);
  }
  return flags;
}

export type DuplicateStrategy = "skip" | "import-all" | "review";

export interface ImportSelection {
  /** Row numbers the user wants to import (only meaningful for `review`). */
  includeRowNumbers?: Set<number>;
}

/** Builds validated Transaction entities for the chosen rows. */
export function buildImportTransactions(
  rows: NormalizedRow[],
  flags: DuplicateFlag[],
  options: {
    accountId: string;
    strategy: DuplicateStrategy;
    selection?: ImportSelection;
    batchId: string;
    timestamp?: string;
  },
): { transactions: Transaction[]; skippedDuplicates: number; invalidRows: NormalizedRow[] } {
  const timestamp = options.timestamp ?? nowIso();
  const duplicateNumbers = new Set(flags.map((flag) => flag.rowNumber));
  const transactions: Transaction[] = [];
  const invalidRows: NormalizedRow[] = [];
  let skippedDuplicates = 0;

  for (const row of rows) {
    if (row.errors.length > 0 || row.amountMinor <= 0 || !row.date) {
      invalidRows.push(row);
      continue;
    }
    const isDuplicate = duplicateNumbers.has(row.rowNumber);
    if (isDuplicate) {
      if (options.strategy === "skip") {
        skippedDuplicates += 1;
        continue;
      }
      if (options.strategy === "review" && !options.selection?.includeRowNumbers?.has(row.rowNumber)) {
        skippedDuplicates += 1;
        continue;
      }
    }
    transactions.push({
      id: newId("txn"),
      description: row.description,
      merchant: row.merchant,
      amountMinor: row.amountMinor,
      currency: row.currency ?? "BDT",
      type: row.type,
      categoryId: row.categoryId,
      accountId: options.accountId,
      transferAccountId: null,
      transferAmountMinor: null,
      date: row.date,
      notes: row.accountLabel ? `Imported account label: ${row.accountLabel}` : "",
      tags: ["imported"],
      source: "import",
      recurringRuleId: null,
      importBatchId: options.batchId,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  }
  return { transactions, skippedDuplicates, invalidRows };
}

export interface ImportErrorRow {
  rowNumber: number;
  message: string;
  raw: Record<string, string>;
}

/** Error report CSV rows for every invalid row and the reason it failed. */
export function buildErrorReportRows(invalidRows: NormalizedRow[], duplicateRows: { rowNumber: number; message: string }[] = []): ImportErrorRow[] {
  return [
    ...invalidRows.map((row) => ({ rowNumber: row.rowNumber, message: row.errors.join(" "), raw: row.raw })),
    ...duplicateRows.map((row) => ({ rowNumber: row.rowNumber, message: row.message, raw: {} })),
  ];
}
