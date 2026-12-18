import { getDb } from "@/lib/db/database";
import { DomainError } from "@/lib/errors";
import { newId } from "@/lib/utils";
import type { Transaction } from "@/types/domain";
import {
  buildErrorReportRows,
  buildImportTransactions,
  type DuplicateFlag,
  type DuplicateStrategy,
  type ImportErrorRow,
  type ImportSelection,
  type NormalizedRow,
} from "@/lib/csv/normalize";
import { bulkAddTransactions } from "@/lib/repositories/transactions";
import { addNotifications } from "@/lib/repositories/notifications";

export interface ImportResult {
  batchId: string;
  totalRows: number;
  imported: number;
  skippedDuplicates: number;
  duplicateRows: DuplicateFlag[];
  invalidRows: NormalizedRow[];
  errors: ImportErrorRow[];
}

/**
 * Persists the outcome of the CSV wizard in a single Dexie transaction:
 * either every valid transaction is written together with a completion
 * notification, or nothing changes and a failure notification is recorded.
 */
export async function runImport(options: {
  rows: NormalizedRow[];
  flags: DuplicateFlag[];
  strategy: DuplicateStrategy;
  selection?: ImportSelection;
  accountId: string;
}): Promise<ImportResult> {
  const db = getDb();
  const account = await db.accounts.get(options.accountId);
  if (!account) throw new DomainError("NOT_FOUND", "Choose an account before importing.");
  if (account.archived) throw new DomainError("INVALID_STATE", "The selected account is archived. Pick an active account.");

  const batchId = newId("imp");
  const { transactions, skippedDuplicates, invalidRows } = buildImportTransactions(options.rows, options.flags, {
    accountId: options.accountId,
    strategy: options.strategy,
    selection: options.selection,
    batchId,
  });
  const duplicateRows = options.flags;
  const errors = buildErrorReportRows(invalidRows, skippedDuplicates > 0 ? duplicateRows.filter((flag) => flag.kind === "existing") : []);
  const result: ImportResult = {
    batchId,
    totalRows: options.rows.length,
    imported: transactions.length,
    skippedDuplicates,
    duplicateRows,
    invalidRows,
    errors,
  };

  try {
    if (transactions.length > 0) {
      await db.transaction("rw", db.transactions, db.notifications, async () => {
        await bulkAddTransactions(transactions);
        await addNotifications([
          {
            title: "CSV import completed",
            description: `${transactions.length} ${transactions.length === 1 ? "transaction was" : "transactions were"} imported into ${account.name}${
              skippedDuplicates > 0 ? `; ${skippedDuplicates} duplicates skipped` : ""
            }${invalidRows.length > 0 ? `; ${invalidRows.length} rows needed attention` : ""}.`,
            type: "import-success",
            relatedHref: "/app/transactions",
          },
        ]);
      });
    }
  } catch (error) {
    await addNotifications([
      {
        title: "CSV import failed",
        description: "Nothing was imported. Your existing transactions were not changed.",
        type: "import-failed",
        relatedHref: "/app/transactions",
      },
    ]).catch(() => undefined);
    throw error;
  }

  return result;
}

/** Convenience wrapper used by tests and seeding to validate importable transactions. */
export function previewImportCount(transactions: Transaction[]): number {
  return transactions.length;
}
