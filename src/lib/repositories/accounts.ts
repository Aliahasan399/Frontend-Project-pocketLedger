import { getDb } from "@/lib/db/database";
import { accountSchema } from "@/lib/db/schemas";
import { DomainError } from "@/lib/errors";
import { nowIso, newId } from "@/lib/utils";
import type { Account, AccountType, CurrencyCode } from "@/types/domain";
import { assertValid } from "@/lib/repositories/validation";

export interface AccountInput {
  name: string;
  type: AccountType;
  currency: CurrencyCode;
  openingBalanceMinor: number;
  color: string;
  icon: string;
  institution?: string;
  isDemo?: boolean;
}

export async function createAccount(input: AccountInput): Promise<Account> {
  const db = getDb();
  const timestamp = nowIso();
  const account = assertValid(accountSchema, {
    id: newId("acc"),
    name: input.name,
    type: input.type,
    currency: input.currency,
    openingBalanceMinor: input.openingBalanceMinor,
    archived: false,
    color: input.color,
    icon: input.icon,
    institution: input.institution,
    isDemo: input.isDemo,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  await db.accounts.add(account);
  return account;
}

export async function updateAccount(id: string, patch: Partial<AccountInput>): Promise<Account> {
  const db = getDb();
  const current = await db.accounts.get(id);
  if (!current) throw new DomainError("NOT_FOUND", "That account no longer exists.");
  const next = assertValid(accountSchema, { ...current, ...patch, id, createdAt: current.createdAt, updatedAt: nowIso() });

  if (next.currency !== current.currency) {
    const hasTransactions = await db.transactions.where("accountId").equals(id).count();
    const hasTransfers = await db.transactions.where("transferAccountId").equals(id).count();
    if (hasTransactions + hasTransfers > 0) {
      throw new DomainError(
        "INVALID_STATE",
        "You can only change the currency of an account that has no transactions yet.",
      );
    }
  }
  await db.accounts.put(next);
  return next;
}

export async function setAccountArchived(id: string, archived: boolean): Promise<Account> {
  const db = getDb();
  const current = await db.accounts.get(id);
  if (!current) throw new DomainError("NOT_FOUND", "That account no longer exists.");
  if (archived) {
    const activeCount = await db.accounts.filter((account) => !account.archived).count();
    if (activeCount <= 1 && !current.archived) {
      throw new DomainError("LAST_ACCOUNT", "Keep at least one active account. Add another account before archiving this one.");
    }
  }
  const next: Account = { ...current, archived, updatedAt: nowIso() };
  await db.accounts.put(next);
  return next;
}

/**
 * Deleting an account that still has history would orphan transactions, so
 * the repository refuses and points the user to archiving instead.
 */
export async function deleteAccount(id: string): Promise<void> {
  const db = getDb();
  const [outgoing, incoming, recurring] = await Promise.all([
    db.transactions.where("accountId").equals(id).count(),
    db.transactions.where("transferAccountId").equals(id).count(),
    db.recurringPayments.where("accountId").equals(id).count(),
  ]);
  if (outgoing + incoming + recurring > 0) {
    throw new DomainError(
      "ACCOUNT_HAS_TRANSACTIONS",
      "This account is referenced by transactions or recurring payments. Archive it instead to keep your history intact.",
    );
  }
  await db.accounts.delete(id);
}
