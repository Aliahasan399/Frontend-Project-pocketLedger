import { getDb } from "@/lib/db/database";
import { transactionSchema } from "@/lib/db/schemas";
import { DomainError } from "@/lib/errors";
import { newId, nowIso, parseTagsInput, unique } from "@/lib/utils";
import type { CurrencyCode, Transaction, TransactionSource, TransactionType } from "@/types/domain";
import { assertValid } from "@/lib/repositories/validation";

export interface TransactionInput {
  description: string;
  merchant: string;
  amountMinor: number;
  currency: CurrencyCode;
  type: TransactionType;
  categoryId: string | null;
  accountId: string;
  transferAccountId?: string | null;
  transferAmountMinor?: number | null;
  date: string;
  notes?: string;
  tags?: string[];
  source?: TransactionSource;
  recurringRuleId?: string | null;
  importBatchId?: string | null;
}

/** Cleans tags supplied as strings or an already-parsed array. */
export function normalizeTags(tags: string[] | undefined): string[] {
  if (!tags || tags.length === 0) return [];
  return unique(tags.flatMap((tag) => parseTagsInput(tag)));
}

async function buildValidatedTransaction(input: TransactionInput, existing?: Transaction): Promise<Transaction> {
  const db = getDb();
  const timestamp = nowIso();
  const isTransfer = input.type === "transfer";

  const [sourceAccount, destinationAccount] = await Promise.all([
    db.accounts.get(input.accountId),
    isTransfer && input.transferAccountId ? db.accounts.get(input.transferAccountId) : Promise.resolve(undefined),
  ]);

  if (!sourceAccount) throw new DomainError("NOT_FOUND", "The selected account does not exist.");
  if (!existing && sourceAccount.archived) {
    throw new DomainError("INVALID_STATE", "You cannot add transactions to an archived account. Unarchive it first.");
  }
  if (isTransfer) {
    if (!destinationAccount) throw new DomainError("NOT_FOUND", "The destination account does not exist.");
    if (destinationAccount.archived) {
      throw new DomainError("INVALID_STATE", "The destination account is archived. Unarchive it or choose another account.");
    }
  }

  if (!isTransfer && input.categoryId) {
    const category = await db.categories.get(input.categoryId);
    if (!category) throw new DomainError("NOT_FOUND", "The selected category does not exist.");
  }

  let transferAmountMinor: number | null = null;
  if (isTransfer && destinationAccount) {
    if (destinationAccount.currency === sourceAccount.currency) {
      transferAmountMinor = input.amountMinor;
    } else if (input.transferAmountMinor) {
      transferAmountMinor = input.transferAmountMinor;
    } else {
      throw new DomainError(
        "VALIDATION_FAILED",
        "Enter the amount the destination account receives in its own currency.",
      );
    }
  }

  const candidate: Transaction = {
    id: existing?.id ?? newId("txn"),
    description: input.description,
    merchant: input.merchant,
    amountMinor: input.amountMinor,
    currency: input.currency,
    type: input.type,
    categoryId: isTransfer ? null : input.categoryId,
    accountId: input.accountId,
    transferAccountId: isTransfer ? (input.transferAccountId ?? null) : null,
    transferAmountMinor: isTransfer ? transferAmountMinor : null,
    date: input.date,
    notes: input.notes ?? "",
    tags: normalizeTags(input.tags),
    source: existing?.source ?? input.source ?? "manual",
    recurringRuleId: existing?.recurringRuleId ?? input.recurringRuleId ?? null,
    importBatchId: existing?.importBatchId ?? input.importBatchId ?? null,
    createdAt: existing?.createdAt ?? timestamp,
    updatedAt: timestamp,
  };

  return assertValid(transactionSchema, candidate);
}

export async function createTransaction(input: TransactionInput): Promise<Transaction> {
  const db = getDb();
  const transaction = await buildValidatedTransaction(input);
  await db.transactions.add(transaction);
  return transaction;
}

export async function updateTransaction(id: string, input: TransactionInput): Promise<Transaction> {
  const db = getDb();
  const existing = await db.transactions.get(id);
  if (!existing) throw new DomainError("NOT_FOUND", "That transaction no longer exists.");
  const transaction = await buildValidatedTransaction(input, existing);
  await db.transactions.put(transaction);
  return transaction;
}

export async function deleteTransaction(id: string): Promise<void> {
  const db = getDb();
  await db.transactions.delete(id);
}

export async function deleteTransactions(ids: string[]): Promise<number> {
  const db = getDb();
  await db.transactions.bulkDelete(ids);
  return ids.length;
}

/** Restores previously deleted transactions (used for undo toasts). */
export async function restoreTransactions(transactions: Transaction[]): Promise<void> {
  const db = getDb();
  await db.transactions.bulkPut(transactions);
}

export async function duplicateTransaction(id: string): Promise<Transaction> {
  const db = getDb();
  const existing = await db.transactions.get(id);
  if (!existing) throw new DomainError("NOT_FOUND", "That transaction no longer exists.");
  return createTransaction({
    description: existing.description,
    merchant: existing.merchant,
    amountMinor: existing.amountMinor,
    currency: existing.currency,
    type: existing.type,
    categoryId: existing.categoryId,
    accountId: existing.accountId,
    transferAccountId: existing.transferAccountId ?? null,
    transferAmountMinor: existing.transferAmountMinor ?? null,
    date: existing.date,
    notes: existing.notes,
    tags: existing.tags,
    source: existing.source === "recurring" ? "manual" : existing.source,
  });
}

export async function bulkSetCategory(ids: string[], categoryId: string): Promise<number> {
  const db = getDb();
  const category = await db.categories.get(categoryId);
  if (!category) throw new DomainError("NOT_FOUND", "The selected category does not exist.");
  let updated = 0;
  await db.transaction("rw", db.transactions, async () => {
    const transactions = await db.transactions.bulkGet(ids);
    const next: Transaction[] = [];
    for (const tx of transactions) {
      if (!tx) continue;
      if (tx.type === "transfer") continue;
      const direction = tx.type === "income" ? "income" : "expense";
      if (category.type !== direction) continue;
      next.push({ ...tx, categoryId, updatedAt: nowIso() });
    }
    await db.transactions.bulkPut(next);
    updated = next.length;
  });
  return updated;
}

/**
 * Validates and stores a batch of fully-formed transactions atomically.
 * Used by the CSV importer and demo loader; any invalid row aborts the batch.
 */
export async function bulkAddTransactions(candidates: Transaction[]): Promise<number> {
  const db = getDb();
  const valid = candidates.map((candidate, index) =>
    assertValid(transactionSchema, candidate, `Transaction ${index + 1} is not valid.`),
  );
  await db.transaction("rw", db.transactions, async () => {
    await db.transactions.bulkAdd(valid);
  });
  return valid.length;
}

/** Finds an existing expense/income with the same date, amount, account, and wording. */
export async function findLikelyDuplicate(
  input: Pick<TransactionInput, "type" | "accountId" | "amountMinor" | "date" | "merchant" | "description">,
  ignoreId?: string,
): Promise<Transaction | null> {
  if (input.type === "transfer") return null;
  const db = getDb();
  const normalized = `${input.merchant} ${input.description}`.trim().toLowerCase().replace(/\s+/g, " ");
  const sameDay = await db.transactions.where("date").equals(input.date).toArray();
  return (
    sameDay.find((tx) => {
      if (tx.id === ignoreId) return false;
      if (tx.type !== input.type || tx.accountId !== input.accountId) return false;
      if (tx.amountMinor !== input.amountMinor) return false;
      const other = `${tx.merchant} ${tx.description}`.trim().toLowerCase().replace(/\s+/g, " ");
      return other === normalized;
    }) ?? null
  );
}

/** Reassigns transactions between accounts when importing into a different account. */
export async function assignTransactionsToAccount(ids: string[], accountId: string): Promise<void> {
  const db = getDb();
  const account = await db.accounts.get(accountId);
  if (!account) throw new DomainError("NOT_FOUND", "The destination account does not exist.");
  const rows = await db.transactions.bulkGet(ids);
  await db.transactions.bulkPut(
    rows.filter((tx): tx is Transaction => Boolean(tx && tx.type !== "transfer")).map((tx) => ({ ...tx, accountId, updatedAt: nowIso() })),
  );
}
