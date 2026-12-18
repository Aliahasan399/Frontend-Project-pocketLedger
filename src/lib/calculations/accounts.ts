import type { Account, CurrencyCode, Transaction } from "@/types/domain";
import type { ConversionContext } from "@/lib/calculations/currency";

/**
 * Balance model
 * -------------
 * openingBalance
 *   + income
 *   + refunds (money returned to the account)
 *   + transfers in (destination side, uses transferAmountMinor when set)
 *   − expenses
 *   − transfers out (source side)
 *
 * Transfers are balance-sheet movements only, so they never appear in income
 * or expense totals. Cross-currency transfers use the source amount on the
 * source account and the recorded received amount on the destination account.
 */
export function calculateAccountBalance(account: Account, transactions: Transaction[]): number {
  let balance = account.openingBalanceMinor;
  for (const tx of transactions) {
    if (tx.type === "transfer") {
      if (tx.accountId === account.id) {
        balance -= tx.amountMinor;
      } else if (tx.transferAccountId === account.id) {
        balance += tx.transferAmountMinor ?? tx.amountMinor;
      }
      continue;
    }
    if (tx.accountId !== account.id) continue;
    if (tx.type === "expense") balance -= tx.amountMinor;
    else if (tx.type === "income" || tx.type === "refund") balance += tx.amountMinor;
  }
  return balance;
}

export interface AccountWithBalance {
  account: Account;
  balanceMinor: number;
  transactionCount: number;
}

export function withAccountBalances(accounts: Account[], transactions: Transaction[]): AccountWithBalance[] {
  const byAccount = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (tx.accountId) {
      const list = byAccount.get(tx.accountId);
      if (list) list.push(tx);
      else byAccount.set(tx.accountId, [tx]);
    }
    if (tx.type === "transfer" && tx.transferAccountId) {
      const list = byAccount.get(tx.transferAccountId);
      if (list) list.push(tx);
      else byAccount.set(tx.transferAccountId, [tx]);
    }
  }
  return accounts.map((account) => {
    const related = byAccount.get(account.id) ?? [];
    return {
      account,
      balanceMinor: calculateAccountBalance(account, related),
      transactionCount: related.filter((tx) => tx.accountId === account.id || tx.transferAccountId === account.id).length,
    };
  });
}

export interface CurrencyTotal {
  currency: CurrencyCode;
  totalMinor: number;
}

export interface TotalBalanceSummary {
  /** Sum of base-currency balances plus convertible foreign balances, in base currency. */
  totalMinor: number;
  byCurrency: CurrencyTotal[];
  /** Foreign currencies that have no manual rate and are shown separately. */
  unconverted: CurrencyTotal[];
  converted: boolean;
}

/**
 * Net position across active accounts. Never adds different currencies
 * directly: each foreign currency is either converted with a manual rate or
 * returned in `unconverted` so the UI can present it separately.
 */
export function calculateTotalBalance(
  accounts: Account[],
  transactions: Transaction[],
  context: ConversionContext,
): TotalBalanceSummary {
  const active = accounts.filter((account) => !account.archived);
  const balances = withAccountBalances(active, transactions);
  const grouped = new Map<CurrencyCode, number>();
  for (const row of balances) {
    grouped.set(row.account.currency, (grouped.get(row.account.currency) ?? 0) + row.balanceMinor);
  }

  const byCurrency: CurrencyTotal[] = [];
  const unconverted: CurrencyTotal[] = [];
  let totalMinor = 0;
  let converted = false;

  for (const [currency, total] of grouped) {
    byCurrency.push({ currency, totalMinor: total });
    if (currency === context.baseCurrency) {
      totalMinor += total;
      continue;
    }
    const convertedAmount = context.toBase(total, currency);
    if (convertedAmount === null) {
      unconverted.push({ currency, totalMinor: total });
    } else {
      totalMinor += convertedAmount;
      converted = true;
    }
  }

  byCurrency.sort((a, b) => b.totalMinor - a.totalMinor);
  return { totalMinor, byCurrency, unconverted, converted };
}

/** Net change in balances during a range (all movements, including transfers). */
export function calculateAccountActivity(
  account: Account,
  transactions: Transaction[],
  range: { start: string; end: string },
): { inflowMinor: number; outflowMinor: number; netMinor: number } {
  let inflowMinor = 0;
  let outflowMinor = 0;
  for (const tx of transactions) {
    if (tx.date < range.start || tx.date > range.end) continue;
    if (tx.type === "transfer") {
      if (tx.accountId === account.id) outflowMinor += tx.amountMinor;
      else if (tx.transferAccountId === account.id) inflowMinor += tx.transferAmountMinor ?? tx.amountMinor;
      continue;
    }
    if (tx.accountId !== account.id) continue;
    if (tx.type === "income" || tx.type === "refund") inflowMinor += tx.amountMinor;
    else if (tx.type === "expense") outflowMinor += tx.amountMinor;
  }
  return { inflowMinor, outflowMinor, netMinor: inflowMinor - outflowMinor };
}
