import { addDays, format, subDays } from "date-fns";
import { toIsoDate } from "@/lib/formatting/date";
import { getDb } from "@/lib/db/database";
import { accountSchema, transactionSchema } from "@/lib/db/schemas";
import { newId, nowIso } from "@/lib/utils";
import type { Account, AccountType, CurrencyCode, Transaction } from "@/types/domain";
import { assertValid } from "@/lib/repositories/validation";

/**
 * Bank connection boundary
 * ------------------------
 * PocketLedger never talks to a real bank from the browser. This module defines
 * the provider shape a future server-backed Plaid integration would implement,
 * and ships a clearly labelled DEMO provider that adds sample accounts and
 * transactions to the local ledger. Nothing here contacts a network.
 */
export interface BankProviderInfo {
  id: string;
  label: string;
  kind: "demo" | "plaid";
  available: boolean;
  /** Shown in the connect dialog so users are never misled about what is real. */
  notice: string;
}

export const BANK_PROVIDERS: BankProviderInfo[] = [
  {
    id: "demo-institutions",
    label: "Demo institutions",
    kind: "demo",
    available: true,
    notice:
      "Simulated for demonstration: adds sample accounts and transactions to this browser. No real bank is contacted and no login is requested.",
  },
  {
    id: "plaid-sandbox",
    label: "Plaid Sandbox (requires server)",
    kind: "plaid",
    available: false,
    notice:
      "Disabled by design. Real Plaid needs server routes for Link tokens, public-token exchange, access-token storage, and transaction sync so secrets never ship to the browser.",
  },
];

export interface DemoInstitution {
  id: string;
  name: string;
  description: string;
  badge: string;
  color: string;
  icon: string;
  account: {
    name: string;
    type: AccountType;
    currency: CurrencyCode;
    openingBalanceMinor: number;
    institution: string;
  };
  /** Sample activity added alongside the account, relative to today. */
  activity: {
    daysAgo: number;
    description: string;
    merchant: string;
    amountMinor: number;
    type: "expense" | "income";
    categoryId: string;
  }[];
}

export const DEMO_INSTITUTIONS: DemoInstitution[] = [
  {
    id: "demo-everyday",
    name: "Demo Bank · Everyday Checking",
    description: "A simulated current account with salary, groceries, and a utility bill.",
    badge: "Simulated bank",
    color: "#2F6F5E",
    icon: "landmark",
    account: {
      name: "Demo Bank Checking",
      type: "bank",
      currency: "BDT",
      openingBalanceMinor: 32_500_00,
      institution: "Demo Bank (simulated)",
    },
    activity: [
      { daysAgo: 12, description: "Monthly salary", merchant: "Demo Employer Ltd", amountMinor: 78_000_00, type: "income", categoryId: "cat-salary" },
      { daysAgo: 10, description: "Weekly groceries", merchant: "Shwapno", amountMinor: 3_450_00, type: "expense", categoryId: "cat-groceries" },
      { daysAgo: 7, description: "Monthly electricity bill", merchant: "DPDC Electricity", amountMinor: 2_180_00, type: "expense", categoryId: "cat-utilities" },
      { daysAgo: 4, description: "Internet bill", merchant: "Home internet", amountMinor: 1_200_00, type: "expense", categoryId: "cat-utilities" },
      { daysAgo: 2, description: "Dinner with family", merchant: "Kacchi Bhai", amountMinor: 1_650_00, type: "expense", categoryId: "cat-food-dining" },
    ],
  },
  {
    id: "demo-wallet",
    name: "Demo Mobile Wallet",
    description: "A simulated mobile wallet for small daily payments and transfers.",
    badge: "Simulated wallet",
    color: "#C27A1A",
    icon: "smartphone",
    account: {
      name: "Demo Mobile Wallet",
      type: "wallet",
      currency: "BDT",
      openingBalanceMinor: 3_200_00,
      institution: "Demo Wallet (simulated)",
    },
    activity: [
      { daysAgo: 6, description: "Ride to office", merchant: "Uber", amountMinor: 280_00, type: "expense", categoryId: "cat-transportation" },
      { daysAgo: 5, description: "Lunch", merchant: "Chillox", amountMinor: 620_00, type: "expense", categoryId: "cat-food-dining" },
      { daysAgo: 3, description: "Mobile recharge", merchant: "Robi", amountMinor: 450_00, type: "expense", categoryId: "cat-utilities" },
      { daysAgo: 1, description: "Streaming subscription", merchant: "Netflix", amountMinor: 800_00, type: "expense", categoryId: "cat-subscriptions" },
    ],
  },
  {
    id: "demo-usd",
    name: "Demo USD Travel Card",
    description: "A simulated foreign-currency card. Foreign balances show separately until you set a manual rate.",
    badge: "Simulated card",
    color: "#7C5CBF",
    icon: "credit-card",
    account: {
      name: "Demo USD Travel Card",
      type: "credit_card",
      currency: "USD",
      openingBalanceMinor: 150_00,
      institution: "Demo Bank (simulated)",
    },
    activity: [
      { daysAgo: 9, description: "Online course", merchant: "Coursera", amountMinor: 39_00, type: "expense", categoryId: "cat-education" },
      { daysAgo: 2, description: "Cloud storage plan", merchant: "Cloud storage", amountMinor: 9_99, type: "expense", categoryId: "cat-subscriptions" },
    ],
  },
];

/**
 * Adds a demo institution's account and sample activity to the local ledger.
 * Everything is tagged as demo so "Clear demo data" can remove it later.
 */
export async function connectDemoInstitution(institutionId: string): Promise<{ account: Account; addedTransactions: number }> {
  const institution = DEMO_INSTITUTIONS.find((item) => item.id === institutionId);
  if (!institution) throw new Error("That demo institution does not exist.");
  const db = getDb();
  const stamp = nowIso();
  const today = new Date();

  const account = assertValid(accountSchema, {
    id: newId("demo-acc"),
    name: institution.account.name,
    type: institution.account.type,
    currency: institution.account.currency,
    openingBalanceMinor: institution.account.openingBalanceMinor,
    archived: false,
    color: institution.color,
    icon: institution.icon,
    institution: institution.account.institution,
    isDemo: true,
    createdAt: stamp,
    updatedAt: stamp,
  });

  const categories = new Set((await db.categories.toArray()).map((category) => category.id));
  const transactions: Transaction[] = institution.activity.map((item) => {
    const date = subDays(today, item.daysAgo);
    // Keep sample activity from landing in the future on the 1st of a month.
    const safeDate = date > today ? today : date;
    return assertValid(transactionSchema, {
      id: newId("demo-txn"),
      description: item.description,
      merchant: item.merchant,
      amountMinor: item.amountMinor,
      currency: institution.account.currency,
      type: item.type,
      categoryId: categories.has(item.categoryId) ? item.categoryId : null,
      accountId: account.id,
      transferAccountId: null,
      transferAmountMinor: null,
      date: toIsoDate(safeDate),
      notes: `Sample activity from ${institution.name} (simulated connection).`,
      tags: ["demo-bank"],
      source: "bank-demo",
      recurringRuleId: null,
      importBatchId: null,
      createdAt: stamp,
      updatedAt: stamp,
    });
  });

  await db.transaction("rw", db.accounts, db.transactions, async () => {
    await db.accounts.add(account);
    if (transactions.length > 0) await db.transactions.bulkAdd(transactions);
  });

  return { account, addedTransactions: transactions.length };
}

/** Human-readable note for the date helper, kept for docs/tests. */
export function demoStatementDate(daysAgo: number, now: Date = new Date()): string {
  const date = addDays(now, -daysAgo);
  return format(date, "yyyy-MM-dd");
}
