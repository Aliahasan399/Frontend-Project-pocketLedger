import Papa from "papaparse";
import type { Account, Category, Transaction } from "@/types/domain";
import type { ConversionContext } from "@/lib/calculations/currency";
import type { DateRange } from "@/lib/dates/periods";
import { isInRange } from "@/lib/calculations/transactions";

export interface CsvLookups {
  categoriesById: Map<string, Category>;
  accountsById: Map<string, Account>;
}

function signedAmount(tx: Transaction): string {
  const major = (tx.amountMinor / 100).toFixed(2);
  if (tx.type === "expense" || tx.type === "transfer") return `-${major}`;
  return major;
}

/**
 * Exports transactions to CSV. Amounts are signed relative to the source
 * account (negative = money out, positive = money in) so the file can be
 * re-imported with the signed-amount mapping.
 */
export function transactionsToCsv(transactions: Transaction[], lookups: CsvLookups): string {
  const rows = transactions.map((tx) => {
    const account = lookups.accountsById.get(tx.accountId);
    const destination = tx.transferAccountId ? lookups.accountsById.get(tx.transferAccountId) : undefined;
    const category = tx.categoryId ? lookups.categoriesById.get(tx.categoryId) : undefined;
    const accountLabel =
      tx.type === "transfer" && destination
        ? `${account?.name ?? "Unknown"} → ${destination.name}`
        : (account?.name ?? "Unknown");
    return {
      Date: tx.date,
      Type: tx.type,
      Description: tx.description,
      Merchant: tx.merchant,
      Category: category?.name ?? "",
      Account: accountLabel,
      Amount: signedAmount(tx),
      Currency: tx.currency,
      Tags: tx.tags.join(", "),
      Notes: tx.notes,
      Source: tx.source,
    };
  });
  return Papa.unparse(rows, {
    columns: ["Date", "Type", "Description", "Merchant", "Category", "Account", "Amount", "Currency", "Tags", "Notes", "Source"],
    newline: "\r\n",
  });
}

export interface MonthlySummaryRow {
  month: string;
  incomeMinor: number;
  expensesMinor: number;
  netMinor: number;
}

/** Aggregates income and net expenses per calendar month in the range. */
export function buildMonthlySummary(
  transactions: Transaction[],
  range: DateRange,
  context: ConversionContext,
): MonthlySummaryRow[] {
  const buckets = new Map<string, MonthlySummaryRow>();
  for (const tx of transactions) {
    if (tx.type === "transfer") continue;
    if (!isInRange(tx.date, range)) continue;
    const converted = context.toBase(tx.amountMinor, tx.currency);
    if (converted === null) continue;
    const month = tx.date.slice(0, 7);
    const row = buckets.get(month) ?? { month, incomeMinor: 0, expensesMinor: 0, netMinor: 0 };
    if (tx.type === "income") row.incomeMinor += converted;
    else if (tx.type === "expense") row.expensesMinor += converted;
    else row.expensesMinor -= converted;
    buckets.set(month, row);
  }
  return [...buckets.values()]
    .map((row) => ({ ...row, netMinor: row.incomeMinor - row.expensesMinor }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

export function monthlySummaryToCsv(rows: MonthlySummaryRow[], baseCurrency: string): string {
  return Papa.unparse(
    rows.map((row) => ({
      Month: row.month,
      Currency: baseCurrency,
      Income: (row.incomeMinor / 100).toFixed(2),
      Expenses: (row.expensesMinor / 100).toFixed(2),
      "Net cash flow": (row.netMinor / 100).toFixed(2),
    })),
    { newline: "\r\n" },
  );
}

/** CSV report of invalid and skipped rows for the import result step. */
export function errorReportToCsv(errors: { rowNumber: number; message: string; raw: Record<string, string> }[]): string {
  const columns = new Set<string>();
  for (const error of errors) {
    for (const key of Object.keys(error.raw)) columns.add(key);
  }
  const columnList = ["Row", "Issue", ...columns];
  return Papa.unparse(
    errors.map((error) => {
      const row: Record<string, string> = { Row: String(error.rowNumber), Issue: error.message };
      for (const key of columns) row[key] = error.raw[key] ?? "";
      return row;
    }),
    { columns: columnList, newline: "\r\n" },
  );
}
