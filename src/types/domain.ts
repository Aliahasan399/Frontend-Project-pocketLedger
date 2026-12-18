/**
 * Domain model for PocketLedger.
 *
 * Money is always stored as integer minor units (1/100 of the major unit) to
 * avoid floating-point drift. All supported currencies use two decimal places.
 * Dates without a time component use the `YYYY-MM-DD` calendar format so that
 * IndexedDB range queries sort lexicographically; timestamps are ISO strings.
 */

export const CURRENCIES = ["BDT", "USD", "EUR", "GBP", "INR", "CAD", "AUD"] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

export const ACCOUNT_TYPES = [
  "cash",
  "bank",
  "savings",
  "credit_card",
  "wallet",
  "other",
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const TRANSACTION_TYPES = ["expense", "income", "transfer", "refund"] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const CATEGORY_TYPES = ["expense", "income"] as const;
export type CategoryType = (typeof CATEGORY_TYPES)[number];

export const BUDGET_PERIODS = ["monthly", "weekly", "custom"] as const;
export type BudgetPeriod = (typeof BUDGET_PERIODS)[number];

export const RECURRING_FREQUENCIES = [
  "weekly",
  "biweekly",
  "monthly",
  "bimonthly",
  "quarterly",
  "yearly",
  "custom",
] as const;
export type RecurringFrequency = (typeof RECURRING_FREQUENCIES)[number];

export const RECURRING_STATUSES = ["active", "paused", "cancelled"] as const;
export type RecurringStatus = (typeof RECURRING_STATUSES)[number];

export const PAYMENT_TYPES = ["expense", "income"] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

export const GOAL_STATUSES = ["active", "completed", "archived"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

export const THEMES = ["light", "dark", "system"] as const;
export type ThemePreference = (typeof THEMES)[number];

export const DATE_FORMATS = ["dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd", "d MMM yyyy"] as const;
export type DateFormatPreference = (typeof DATE_FORMATS)[number];

export const NUMBER_FORMATS = ["indian", "western"] as const;
export type NumberFormatPreference = (typeof NUMBER_FORMATS)[number];

export const MATCH_FIELDS = ["merchant", "description", "either"] as const;
export type MatchField = (typeof MATCH_FIELDS)[number];

export const MATCH_TYPES = ["contains", "equals", "starts_with"] as const;
export type MatchType = (typeof MATCH_TYPES)[number];

export const NOTIFICATION_TYPES = [
  "budget-warning",
  "budget-exceeded",
  "subscription",
  "bill-due",
  "savings-milestone",
  "import-success",
  "import-failed",
  "data-warning",
  "info",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const TRANSACTION_SOURCES = [
  "manual",
  "import",
  "recurring",
  "demo",
  "bank-demo",
] as const;
export type TransactionSource = (typeof TRANSACTION_SOURCES)[number];

export type EntityId = string;
export type IsoDate = string; // YYYY-MM-DD
export type IsoTimestamp = string;

export interface UserPreferences {
  id: "default";
  displayName: string;
  baseCurrency: CurrencyCode;
  locale: string;
  dateFormat: DateFormatPreference;
  numberFormat: NumberFormatPreference;
  firstDayOfWeek: 0 | 1 | 6;
  timezone: string;
  theme: ThemePreference;
  reducedMotion: "system" | "reduce";
  onboardingCompleted: boolean;
  monthlyIncomeEstimateMinor: number | null;
  irregularIncome: boolean;
  budgetWarningThreshold: number;
  notifications: {
    budgetWarnings: boolean;
    upcomingBills: boolean;
    subscriptionReminders: boolean;
    savingsReminders: boolean;
    browserNotifications: boolean;
  };
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

export interface Account {
  id: EntityId;
  name: string;
  type: AccountType;
  currency: CurrencyCode;
  openingBalanceMinor: number;
  archived: boolean;
  color: string;
  icon: string;
  /** Free-form label shown as a "Demo" hint for simulated institutions. */
  institution?: string;
  isDemo?: boolean;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

export interface Category {
  id: EntityId;
  name: string;
  type: CategoryType;
  color: string;
  icon: string;
  isDefault: boolean;
}

export interface Transaction {
  id: EntityId;
  description: string;
  merchant: string;
  /** Always a positive integer in minor units. Direction comes from `type`. */
  amountMinor: number;
  currency: CurrencyCode;
  type: TransactionType;
  categoryId: EntityId | null;
  /** Source account. For transfers this is the account money leaves. */
  accountId: EntityId;
  /** Destination account for transfers. */
  transferAccountId?: EntityId | null;
  /** Amount credited to the destination account when a transfer crosses currencies. */
  transferAmountMinor?: number | null;
  date: IsoDate;
  notes: string;
  tags: string[];
  source: TransactionSource;
  recurringRuleId?: EntityId | null;
  importBatchId?: string | null;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

export interface Budget {
  id: EntityId;
  name: string;
  amountMinor: number;
  currency: CurrencyCode;
  /** `null` means an overall spending limit across all expense categories. */
  categoryId: EntityId | null;
  period: BudgetPeriod;
  startDate: IsoDate;
  /** Only used for custom budgets. */
  endDate?: IsoDate | null;
  warningThreshold: number;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

export interface RecurringPayment {
  id: EntityId;
  name: string;
  amountMinor: number;
  currency: CurrencyCode;
  type: PaymentType;
  categoryId: EntityId | null;
  accountId: EntityId;
  frequency: RecurringFrequency;
  /** Step size used only when frequency is `custom` (days). */
  interval: number;
  startDate: IsoDate;
  nextDueDate: IsoDate;
  endDate?: IsoDate | null;
  status: RecurringStatus;
  reminderDaysBefore: number;
  notes: string;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

export interface SavingsGoal {
  id: EntityId;
  name: string;
  targetAmountMinor: number;
  currency: CurrencyCode;
  targetDate?: IsoDate | null;
  monthlyContributionMinor: number | null;
  icon: string;
  color: string;
  notes: string;
  status: GoalStatus;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

export interface SavingsContribution {
  id: EntityId;
  goalId: EntityId;
  amountMinor: number;
  currency: CurrencyCode;
  date: IsoDate;
  notes: string;
  createdAt: IsoTimestamp;
}

export interface CategorizationRule {
  id: EntityId;
  name: string;
  field: MatchField;
  matchingType: MatchType;
  matchingValue: string;
  categoryId: EntityId;
  priority: number;
  enabled: boolean;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

export interface AppNotification {
  id: EntityId;
  title: string;
  description: string;
  type: NotificationType;
  read: boolean;
  createdAt: IsoTimestamp;
  relatedHref?: string | null;
  /** Prevents re-creating the same scheduled alert on every load. */
  dedupeKey?: string | null;
}

export interface CurrencyExchangeRate {
  /** Composite key: `${baseCurrency}_${targetCurrency}`. */
  id: string;
  baseCurrency: CurrencyCode;
  targetCurrency: CurrencyCode;
  /** How many units of `targetCurrency` one unit of `baseCurrency` buys. */
  rate: number;
  effectiveDate: IsoDate;
  source: "manual";
}

export interface CalendarReminder {
  id: EntityId;
  title: string;
  date: IsoDate;
  notes: string;
  createdAt: IsoTimestamp;
}

export interface CategoryLookup {
  byId: Map<EntityId, Category>;
}

export interface AccountLookup {
  byId: Map<EntityId, Account>;
}
