import { getDb } from "@/lib/db/database";
import { createDefaultPreferences } from "@/lib/db/defaults";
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

export interface AppData {
  preferences: UserPreferences;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  recurringPayments: RecurringPayment[];
  savingsGoals: SavingsGoal[];
  savingsContributions: SavingsContribution[];
  categorizationRules: CategorizationRule[];
  notifications: AppNotification[];
  exchangeRates: CurrencyExchangeRate[];
  reminders: CalendarReminder[];
}

/** Reads every table in one pass. Transactions are newest-first for display. */
export async function loadAppData(): Promise<AppData> {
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
    db.preferences.get("default"),
    db.accounts.toArray(),
    db.categories.toArray(),
    db.transactions.orderBy("date").reverse().toArray(),
    db.budgets.toArray(),
    db.recurringPayments.orderBy("nextDueDate").toArray(),
    db.savingsGoals.toArray(),
    db.savingsContributions.orderBy("date").reverse().toArray(),
    db.categorizationRules.orderBy("priority").toArray(),
    db.notifications.orderBy("createdAt").reverse().toArray(),
    db.exchangeRates.toArray(),
    db.reminders.orderBy("date").toArray(),
  ]);

  return {
    preferences: preferences ?? createDefaultPreferences(),
    accounts: accounts.sort((a, b) => a.name.localeCompare(b.name)),
    categories: categories.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name)),
    transactions,
    budgets: budgets.sort((a, b) => a.name.localeCompare(b.name)),
    recurringPayments,
    savingsGoals: savingsGoals.sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    savingsContributions,
    categorizationRules,
    notifications,
    exchangeRates,
    reminders,
  };
}
