import { DEFAULT_CATEGORIES } from "@/constants/categories";
import type {
  CategorizationRule,
  Category,
  UserPreferences,
} from "@/types/domain";
import { nowIso } from "@/lib/utils";

export function createDefaultPreferences(overrides: Partial<UserPreferences> = {}): UserPreferences {
  const timestamp = nowIso();
  return {
    id: "default",
    displayName: "",
    baseCurrency: "BDT",
    locale: "en-BD",
    dateFormat: "dd/MM/yyyy",
    numberFormat: "indian",
    firstDayOfWeek: 0,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dhaka",
    theme: "system",
    reducedMotion: "system",
    onboardingCompleted: false,
    monthlyIncomeEstimateMinor: null,
    irregularIncome: false,
    budgetWarningThreshold: 80,
    notifications: {
      budgetWarnings: true,
      upcomingBills: true,
      subscriptionReminders: true,
      savingsReminders: true,
      browserNotifications: false,
    },
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  };
}

export function createDefaultCategories(isDefault = true): Category[] {
  return DEFAULT_CATEGORIES.map((category) => ({
    id: category.id,
    name: category.name,
    type: category.type,
    color: category.color,
    icon: category.icon,
    isDefault,
  }));
}

/** Starter deterministic rules that demonstrate category suggestions. */
export function createStarterRules(stamp: string = nowIso()): CategorizationRule[] {
  const timestamp = stamp;
  const seeds: Omit<CategorizationRule, "createdAt" | "updatedAt">[] = [
    {
      id: "rule-uber",
      name: "Uber rides",
      field: "merchant",
      matchingType: "contains",
      matchingValue: "uber",
      categoryId: "cat-transportation",
      priority: 10,
      enabled: true,
    },
    {
      id: "rule-pathao",
      name: "Pathao rides",
      field: "merchant",
      matchingType: "contains",
      matchingValue: "pathao",
      categoryId: "cat-transportation",
      priority: 10,
      enabled: true,
    },
    {
      id: "rule-netflix",
      name: "Netflix subscription",
      field: "merchant",
      matchingType: "contains",
      matchingValue: "netflix",
      categoryId: "cat-subscriptions",
      priority: 10,
      enabled: true,
    },
    {
      id: "rule-spotify",
      name: "Spotify subscription",
      field: "merchant",
      matchingType: "contains",
      matchingValue: "spotify",
      categoryId: "cat-subscriptions",
      priority: 10,
      enabled: true,
    },
    {
      id: "rule-electricity",
      name: "Electricity bill",
      field: "description",
      matchingType: "contains",
      matchingValue: "electricity",
      categoryId: "cat-utilities",
      priority: 20,
      enabled: true,
    },
    {
      id: "rule-groceries",
      name: "Grocery stores",
      field: "merchant",
      matchingType: "contains",
      matchingValue: "grocery",
      categoryId: "cat-groceries",
      priority: 20,
      enabled: true,
    },
  ];
  return seeds.map((seed) => ({ ...seed, createdAt: timestamp, updatedAt: timestamp }));
}
