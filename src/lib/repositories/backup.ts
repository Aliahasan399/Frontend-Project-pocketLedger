import { getDb } from "@/lib/db/database";
import { backupSchema, type BackupFile } from "@/lib/db/schemas";
import { DomainError } from "@/lib/errors";
import { nowIso } from "@/lib/utils";

/** Collects every table into a versioned backup envelope. */
export async function buildBackup(): Promise<BackupFile> {
  const db = getDb();
  const [
    preferences,
    accounts,
    categories,
    transactions,
    budgets,
    recurringPayments,
    savingsGoals,
    savingsContributions,
    categorizationRules,
    notifications,
    exchangeRates,
    reminders,
  ] = await Promise.all([
    db.preferences.toArray(),
    db.accounts.toArray(),
    db.categories.toArray(),
    db.transactions.toArray(),
    db.budgets.toArray(),
    db.recurringPayments.toArray(),
    db.savingsGoals.toArray(),
    db.savingsContributions.toArray(),
    db.categorizationRules.toArray(),
    db.notifications.toArray(),
    db.exchangeRates.toArray(),
    db.reminders.toArray(),
  ]);

  const backup = {
    app: "pocketledger" as const,
    version: 1 as const,
    exportedAt: nowIso(),
    data: {
      preferences,
      accounts,
      categories,
      transactions,
      budgets,
      recurringPayments,
      savingsGoals,
      savingsContributions,
      categorizationRules,
      notifications,
      exchangeRates,
      reminders,
    },
  };
  return backup;
}

/** Parses and validates an uploaded backup before anything is written. */
export function validateBackup(raw: unknown): BackupFile {
  const result = backupSchema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue?.path?.join(".") ?? "file";
    throw new DomainError("INVALID_BACKUP", `This backup file is not valid (${path}: ${issue?.message ?? "unexpected format"}).`);
  }
  return result.data;
}

export function parseBackupText(text: string): BackupFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new DomainError("INVALID_BACKUP", "This file is not valid JSON. Choose a PocketLedger JSON backup.");
  }
  return validateBackup(raw);
}

/**
 * Replaces all local data with the backup in one transaction. If any write
 * fails the transaction rolls back and existing data stays untouched.
 */
export async function restoreBackup(backup: BackupFile): Promise<void> {
  const db = getDb();
  const { data } = backup;
  await db.transaction(
    "rw",
    [
      db.preferences,
      db.accounts,
      db.categories,
      db.transactions,
      db.budgets,
      db.recurringPayments,
      db.savingsGoals,
      db.savingsContributions,
      db.categorizationRules,
      db.notifications,
      db.exchangeRates,
      db.reminders,
    ],
    async () => {
      await Promise.all([
        db.preferences.clear(),
        db.accounts.clear(),
        db.categories.clear(),
        db.transactions.clear(),
        db.budgets.clear(),
        db.recurringPayments.clear(),
        db.savingsGoals.clear(),
        db.savingsContributions.clear(),
        db.categorizationRules.clear(),
        db.notifications.clear(),
        db.exchangeRates.clear(),
        db.reminders.clear(),
      ]);
      await db.preferences.bulkPut(data.preferences);
      await db.accounts.bulkPut(data.accounts);
      await db.categories.bulkPut(data.categories);
      await db.transactions.bulkPut(data.transactions);
      await db.budgets.bulkPut(data.budgets);
      await db.recurringPayments.bulkPut(data.recurringPayments);
      await db.savingsGoals.bulkPut(data.savingsGoals);
      await db.savingsContributions.bulkPut(data.savingsContributions);
      await db.categorizationRules.bulkPut(data.categorizationRules);
      await db.notifications.bulkPut(data.notifications);
      await db.exchangeRates.bulkPut(data.exchangeRates);
      await db.reminders.bulkPut(data.reminders);
    },
  );
}

/** Wipes every table (preferences included) for a fresh onboarding. */
export async function resetAllData(): Promise<void> {
  const db = getDb();
  await db.transaction(
    "rw",
    [
      db.preferences,
      db.accounts,
      db.categories,
      db.transactions,
      db.budgets,
      db.recurringPayments,
      db.savingsGoals,
      db.savingsContributions,
      db.categorizationRules,
      db.notifications,
      db.exchangeRates,
      db.reminders,
    ],
    async () => {
      await Promise.all([
        db.preferences.clear(),
        db.accounts.clear(),
        db.categories.clear(),
        db.transactions.clear(),
        db.budgets.clear(),
        db.recurringPayments.clear(),
        db.savingsGoals.clear(),
        db.savingsContributions.clear(),
        db.categorizationRules.clear(),
        db.notifications.clear(),
        db.exchangeRates.clear(),
        db.reminders.clear(),
      ]);
    },
  );
}

/**
 * Removes only seeded demo records (ids prefixed `demo-` or demo accounts and
 * anything attached to them). User-created data and default categories stay.
 */
export async function clearDemoData(): Promise<{ transactions: number; accounts: number }> {
  const db = getDb();
  const isDemoId = (id: string | undefined | null) => Boolean(id && id.startsWith("demo-"));

  return db.transaction(
    "rw",
    [
      db.accounts,
      db.transactions,
      db.budgets,
      db.recurringPayments,
      db.savingsGoals,
      db.savingsContributions,
      db.notifications,
      db.reminders,
      db.categorizationRules,
    ],
    async () => {
      const demoAccounts = await db.accounts.filter((account) => isDemoId(account.id) || account.isDemo === true).toArray();
      const demoAccountIds = new Set(demoAccounts.map((account) => account.id));

      const demoTransactions = await db.transactions
        .filter((tx) => isDemoId(tx.id) || tx.source === "demo" || tx.source === "bank-demo" || demoAccountIds.has(tx.accountId))
        .toArray();
      const removedTxIds = new Set(demoTransactions.map((tx) => tx.id));
      if (removedTxIds.size > 0) await db.transactions.bulkDelete([...removedTxIds]);
      if (demoAccounts.length > 0) await db.accounts.bulkDelete(demoAccounts.map((account) => account.id));

      const purge = async <T extends { id: string }>(table: { filter: (fn: (row: T) => boolean) => { primaryKeys: () => Promise<string[]> }; bulkDelete: (keys: string[]) => Promise<void> }) => {
        const keys = await table.filter((row) => isDemoId(row.id)).primaryKeys();
        if (keys.length > 0) await table.bulkDelete(keys);
      };
      await purge(db.budgets);
      await purge(db.recurringPayments);
      await purge(db.savingsContributions);
      await purge(db.savingsGoals);
      await purge(db.notifications);
      await purge(db.reminders);
      await purge(db.categorizationRules);

      return { transactions: removedTxIds.size, accounts: demoAccounts.length };
    },
  );
}
