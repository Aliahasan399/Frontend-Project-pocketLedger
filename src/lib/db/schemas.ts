import { z } from "zod";
import {
  ACCOUNT_TYPES,
  BUDGET_PERIODS,
  CATEGORY_TYPES,
  CURRENCIES,
  DATE_FORMATS,
  GOAL_STATUSES,
  MATCH_FIELDS,
  MATCH_TYPES,
  NOTIFICATION_TYPES,
  NUMBER_FORMATS,
  PAYMENT_TYPES,
  RECURRING_FREQUENCIES,
  RECURRING_STATUSES,
  THEMES,
  TRANSACTION_SOURCES,
  TRANSACTION_TYPES,
} from "@/types/domain";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD date format");
const timestamp = z.string().min(1);
const id = z.string().trim().min(1, "An id is required");
const currency = z.enum(CURRENCIES);
const minor = z.number().int("Amounts must be whole minor units");

export const preferencesSchema = z.object({
  id: z.literal("default"),
  displayName: z.string().trim().max(60),
  baseCurrency: currency,
  locale: z.string().trim().min(2).max(16),
  dateFormat: z.enum(DATE_FORMATS),
  numberFormat: z.enum(NUMBER_FORMATS),
  firstDayOfWeek: z.union([z.literal(0), z.literal(1), z.literal(6)]),
  timezone: z.string().trim().min(1).max(64),
  theme: z.enum(THEMES),
  reducedMotion: z.enum(["system", "reduce"]),
  onboardingCompleted: z.boolean(),
  monthlyIncomeEstimateMinor: minor.nonnegative().nullable(),
  irregularIncome: z.boolean(),
  budgetWarningThreshold: z.number().min(0).max(200),
  notifications: z.object({
    budgetWarnings: z.boolean(),
    upcomingBills: z.boolean(),
    subscriptionReminders: z.boolean(),
    savingsReminders: z.boolean(),
    browserNotifications: z.boolean(),
  }),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const accountSchema = z.object({
  id,
  name: z.string().trim().min(1, "Account name is required").max(60),
  type: z.enum(ACCOUNT_TYPES),
  currency,
  openingBalanceMinor: minor,
  archived: z.boolean(),
  color: z.string().trim().min(3),
  icon: z.string().trim().min(1),
  institution: z.string().trim().max(80).optional(),
  isDemo: z.boolean().optional(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const categorySchema = z.object({
  id,
  name: z.string().trim().min(1, "Category name is required").max(40),
  type: z.enum(CATEGORY_TYPES),
  color: z.string().trim().min(3),
  icon: z.string().trim().min(1),
  isDefault: z.boolean(),
});

export const transactionSchema = z
  .object({
    id,
    description: z.string().trim().min(1, "Description is required").max(160),
    merchant: z.string().trim().max(120),
    // Zero-amount transactions are rejected; direction is expressed by `type`.
    amountMinor: minor.positive("Amount must be greater than zero"),
    currency,
    type: z.enum(TRANSACTION_TYPES),
    categoryId: id.nullable(),
    accountId: id,
    transferAccountId: id.nullable().optional(),
    transferAmountMinor: minor.positive().nullable().optional(),
    date: isoDate,
    notes: z.string().max(2000),
    tags: z.array(z.string().trim().min(1).max(30)).max(20),
    source: z.enum(TRANSACTION_SOURCES),
    recurringRuleId: id.nullable().optional(),
    importBatchId: z.string().nullable().optional(),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .superRefine((value, ctx) => {
    if (value.type === "transfer") {
      if (!value.transferAccountId) {
        ctx.addIssue({ code: "custom", path: ["transferAccountId"], message: "Choose a destination account" });
      } else if (value.transferAccountId === value.accountId) {
        ctx.addIssue({
          code: "custom",
          path: ["transferAccountId"],
          message: "Source and destination accounts must be different",
        });
      }
      if (value.categoryId !== null) {
        ctx.addIssue({ code: "custom", path: ["categoryId"], message: "Transfers do not use a category" });
      }
    } else if (value.transferAccountId) {
      ctx.addIssue({ code: "custom", path: ["transferAccountId"], message: "Only transfers have a destination account" });
    }
  });

export const budgetSchema = z
  .object({
    id,
    name: z.string().trim().min(1, "Budget name is required").max(60),
    amountMinor: minor.positive("Budget limit must be greater than zero"),
    currency,
    categoryId: id.nullable(),
    period: z.enum(BUDGET_PERIODS),
    startDate: isoDate,
    endDate: isoDate.nullable().optional(),
    warningThreshold: z.number().min(1).max(200),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .superRefine((value, ctx) => {
    if (value.period === "custom") {
      if (!value.endDate) {
        ctx.addIssue({ code: "custom", path: ["endDate"], message: "Custom budgets need an end date" });
      } else if (value.endDate < value.startDate) {
        ctx.addIssue({ code: "custom", path: ["endDate"], message: "End date must be on or after the start date" });
      }
    }
  });

export const recurringPaymentSchema = z.object({
  id,
  name: z.string().trim().min(1, "Name is required").max(70),
  amountMinor: minor.positive("Amount must be greater than zero"),
  currency,
  type: z.enum(PAYMENT_TYPES),
  categoryId: id.nullable(),
  accountId: id,
  frequency: z.enum(RECURRING_FREQUENCIES),
  interval: z.number().int().min(1).max(365),
  startDate: isoDate,
  nextDueDate: isoDate,
  endDate: isoDate.nullable().optional(),
  status: z.enum(RECURRING_STATUSES),
  reminderDaysBefore: z.number().int().min(0).max(30),
  notes: z.string().max(1000),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const savingsGoalSchema = z.object({
  id,
  name: z.string().trim().min(1, "Goal name is required").max(60),
  targetAmountMinor: minor.positive("Target must be greater than zero"),
  currency,
  targetDate: isoDate.nullable().optional(),
  monthlyContributionMinor: minor.nonnegative().nullable(),
  icon: z.string().trim().min(1),
  color: z.string().trim().min(3),
  notes: z.string().max(1000),
  status: z.enum(GOAL_STATUSES),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const savingsContributionSchema = z.object({
  id,
  goalId: id,
  amountMinor: minor.positive("Contribution must be greater than zero"),
  currency,
  date: isoDate,
  notes: z.string().max(500),
  createdAt: timestamp,
});

export const categorizationRuleSchema = z.object({
  id,
  name: z.string().trim().min(1, "Rule name is required").max(60),
  field: z.enum(MATCH_FIELDS),
  matchingType: z.enum(MATCH_TYPES),
  matchingValue: z.string().trim().min(1, "Matching text is required").max(80),
  categoryId: id,
  priority: z.number().int().min(0).max(9999),
  enabled: z.boolean(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const notificationSchema = z.object({
  id,
  title: z.string().trim().min(1),
  description: z.string(),
  type: z.enum(NOTIFICATION_TYPES),
  read: z.boolean(),
  createdAt: timestamp,
  relatedHref: z.string().nullable().optional(),
  dedupeKey: z.string().nullable().optional(),
});

export const exchangeRateSchema = z.object({
  id,
  baseCurrency: currency,
  targetCurrency: currency,
  rate: z.number().positive("Rate must be greater than zero"),
  effectiveDate: isoDate,
  source: z.literal("manual"),
});

export const reminderSchema = z.object({
  id,
  title: z.string().trim().min(1, "Reminder title is required").max(80),
  date: isoDate,
  notes: z.string().max(500),
  createdAt: timestamp,
});

/** Schema for the JSON backup envelope. */
export const backupSchema = z.object({
  app: z.literal("pocketledger"),
  version: z.literal(1),
  exportedAt: timestamp,
  data: z.object({
    preferences: z.array(preferencesSchema).min(1),
    accounts: z.array(accountSchema),
    categories: z.array(categorySchema),
    transactions: z.array(transactionSchema),
    budgets: z.array(budgetSchema),
    recurringPayments: z.array(recurringPaymentSchema),
    savingsGoals: z.array(savingsGoalSchema),
    savingsContributions: z.array(savingsContributionSchema),
    categorizationRules: z.array(categorizationRuleSchema),
    notifications: z.array(notificationSchema),
    exchangeRates: z.array(exchangeRateSchema),
    reminders: z.array(reminderSchema),
  }),
});

export type BackupFile = z.infer<typeof backupSchema>;
