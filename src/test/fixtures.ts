import type {
  Account,
  Budget,
  Category,
  CurrencyCode,
  CurrencyExchangeRate,
  RecurringPayment,
  SavingsContribution,
  SavingsGoal,
  Transaction,
} from "@/types/domain";

let sequence = 0;
export function nextTestId(prefix: string): string {
  sequence += 1;
  return `${prefix}-${sequence}`;
}

export function resetTestSequence(): void {
  sequence = 0;
}

export function makeCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: nextTestId("cat"),
    name: "Food & Dining",
    type: "expense",
    color: "#C27A1A",
    icon: "utensils",
    isDefault: false,
    ...overrides,
  };
}

export function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: nextTestId("acc"),
    name: "Test Bank",
    type: "bank",
    currency: "BDT",
    openingBalanceMinor: 100_000_00,
    archived: false,
    color: "#2F6F5E",
    icon: "landmark",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

export function makeTransaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: nextTestId("txn"),
    description: "Lunch",
    merchant: "Cafe",
    amountMinor: 500_00,
    currency: "BDT",
    type: "expense",
    categoryId: "cat-food",
    accountId: "acc-bank",
    transferAccountId: null,
    transferAmountMinor: null,
    date: "2026-03-10",
    notes: "",
    tags: [],
    source: "manual",
    recurringRuleId: null,
    createdAt: "2026-03-10T10:00:00.000Z",
    updatedAt: "2026-03-10T10:00:00.000Z",
    ...overrides,
  };
}

export function makeBudget(overrides: Partial<Budget> = {}): Budget {
  return {
    id: nextTestId("bud"),
    name: "Food & Dining",
    amountMinor: 1_000_000,
    currency: "BDT",
    categoryId: "cat-food",
    period: "monthly",
    startDate: "2026-01-01",
    endDate: null,
    warningThreshold: 80,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

export function makeRate(baseCurrency: CurrencyCode, targetCurrency: CurrencyCode, rate: number): CurrencyExchangeRate {
  return {
    id: `${baseCurrency}_${targetCurrency}`,
    baseCurrency,
    targetCurrency,
    rate,
    effectiveDate: "2026-01-01",
    source: "manual",
  };
}

export function makeRecurring(overrides: Partial<RecurringPayment> = {}): RecurringPayment {
  return {
    id: nextTestId("rec"),
    name: "Streaming plan",
    amountMinor: 800_00,
    currency: "BDT",
    type: "expense",
    categoryId: "cat-subs",
    accountId: "acc-bank",
    frequency: "monthly",
    interval: 1,
    startDate: "2026-01-15",
    nextDueDate: "2026-04-15",
    endDate: null,
    status: "active",
    reminderDaysBefore: 3,
    notes: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

export function makeGoal(overrides: Partial<SavingsGoal> = {}): SavingsGoal {
  return {
    id: nextTestId("goal"),
    name: "Emergency fund",
    targetAmountMinor: 100_000_00,
    currency: "BDT",
    targetDate: null,
    monthlyContributionMinor: null,
    icon: "shield",
    color: "#2F6F5E",
    notes: "",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

export function makeContribution(goalId: string, amountMinor: number, date = "2026-01-05"): SavingsContribution {
  return {
    id: nextTestId("contrib"),
    goalId,
    amountMinor,
    currency: "BDT",
    date,
    notes: "",
    createdAt: `${date}T10:00:00.000Z`,
  };
}
