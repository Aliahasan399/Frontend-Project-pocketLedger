import Dexie, { type Table } from "dexie";
import type {
  Account,
  AppNotification,
  Budget,
  CategorizationRule,
  Category,
  CalendarReminder,
  CurrencyExchangeRate,
  RecurringPayment,
  SavingsContribution,
  SavingsGoal,
  Transaction,
  UserPreferences,
} from "@/types/domain";

/**
 * IndexedDB schema.
 *
 * Versioning: never edit an existing version's store definitions. Add a new
 * `this.version(n).stores({...}).upgrade(tx => ...)` block when the schema
 * changes. See docs/DATA_MODEL.md for the migration checklist.
 */
export class PocketLedgerDatabase extends Dexie {
  preferences!: Table<UserPreferences, string>;
  accounts!: Table<Account, string>;
  categories!: Table<Category, string>;
  transactions!: Table<Transaction, string>;
  budgets!: Table<Budget, string>;
  recurringPayments!: Table<RecurringPayment, string>;
  savingsGoals!: Table<SavingsGoal, string>;
  savingsContributions!: Table<SavingsContribution, string>;
  categorizationRules!: Table<CategorizationRule, string>;
  notifications!: Table<AppNotification, string>;
  exchangeRates!: Table<CurrencyExchangeRate, string>;
  reminders!: Table<CalendarReminder, string>;

  constructor() {
    super("pocketledger");
    this.version(1).stores({
      preferences: "id",
      accounts: "id, type, currency, archived",
      categories: "id, type, name",
      transactions: "id, date, type, categoryId, accountId, transferAccountId, currency, recurringRuleId, *tags",
      budgets: "id, categoryId, period, startDate",
      recurringPayments: "id, status, nextDueDate, categoryId, accountId",
      savingsGoals: "id, status",
      savingsContributions: "id, goalId, date",
      categorizationRules: "id, categoryId, priority",
      notifications: "id, read, createdAt, type, dedupeKey",
      exchangeRates: "id, baseCurrency, targetCurrency",
      reminders: "id, date",
    });
  }
}

let instance: PocketLedgerDatabase | null = null;

/** Lazily creates the single browser database instance. Never call during SSR. */
export function getDb(): PocketLedgerDatabase {
  if (typeof window === "undefined") {
    throw new Error("PocketLedger's local database is only available in the browser.");
  }
  if (!instance) instance = new PocketLedgerDatabase();
  return instance;
}

export const TABLE_NAMES = [
  "preferences",
  "accounts",
  "categories",
  "transactions",
  "budgets",
  "recurringPayments",
  "savingsGoals",
  "savingsContributions",
  "categorizationRules",
  "notifications",
  "exchangeRates",
  "reminders",
] as const;

export type TableName = (typeof TABLE_NAMES)[number];
