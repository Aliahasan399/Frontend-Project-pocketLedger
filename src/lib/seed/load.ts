import { getDb } from "@/lib/db/database";
import { createDefaultCategories, createDefaultPreferences, createStarterRules } from "@/lib/db/defaults";
import { nowIso } from "@/lib/utils";
import { buildDemoDataset, type DemoScenarioId } from "@/lib/seed/scenarios";
import { getPreferences, updatePreferences } from "@/lib/repositories/preferences";
import type { UserPreferences } from "@/types/domain";

async function clearWorkspaceTables(): Promise<void> {
  const db = getDb();
  await db.transaction(
    "rw",
    [
      db.accounts,
      db.categories,
      db.transactions,
      db.budgets,
      db.recurringPayments,
      db.savingsGoals,
      db.savingsContributions,
      db.categorizationRules,
      db.notifications,
      db.exchangeRates,
      db.reminders,
    ],
    async () => {
      await Promise.all([
        db.accounts.clear(),
        db.categories.clear(),
        db.transactions.clear(),
        db.budgets.clear(),
        db.recurringPayments.clear(),
        db.savingsGoals.clear(),
        db.savingsContributions.clear(),
        db.categorizationRules.clear(),
        db.notifications.clear(),
        db.exchangeRates.clear(),
        db.reminders.clear(),
      ]);
    },
  );
}

/**
 * Replaces the financial workspace with a demo scenario. Preferences (name,
 * currency, theme) are preserved; the caller may also pass overrides to apply
 * at the same time.
 */
export async function loadDemoScenario(
  scenarioId: DemoScenarioId,
  preferenceOverrides?: Partial<UserPreferences>,
  now: Date = new Date(),
): Promise<void> {
  const db = getDb();
  const dataset = buildDemoDataset(scenarioId, now);
  await clearWorkspaceTables();
  await db.transaction(
    "rw",
    [
      db.accounts,
      db.categories,
      db.transactions,
      db.budgets,
      db.recurringPayments,
      db.savingsGoals,
      db.savingsContributions,
      db.categorizationRules,
      db.notifications,
      db.exchangeRates,
      db.reminders,
    ],
    async () => {
      await db.accounts.bulkPut(dataset.accounts);
      await db.categories.bulkPut(dataset.categories);
      await db.transactions.bulkPut(dataset.transactions);
      await db.budgets.bulkPut(dataset.budgets);
      await db.recurringPayments.bulkPut(dataset.recurringPayments);
      await db.savingsGoals.bulkPut(dataset.savingsGoals);
      await db.savingsContributions.bulkPut(dataset.savingsContributions);
      await db.categorizationRules.bulkPut(dataset.categorizationRules);
      await db.notifications.bulkPut(dataset.notifications);
      await db.exchangeRates.bulkPut(dataset.exchangeRates);
      await db.reminders.bulkPut(dataset.reminders);
    },
  );
  await updatePreferences({ ...preferenceOverrides, onboardingCompleted: true });
}

/** Starts a clean workspace that keeps editable default categories and starter rules. */
export async function loadEmptyWorkspace(preferenceOverrides?: Partial<UserPreferences>): Promise<void> {
  const db = getDb();
  await clearWorkspaceTables();
  await db.transaction("rw", db.categories, db.categorizationRules, async () => {
    await db.categories.bulkPut(createDefaultCategories());
    await db.categorizationRules.bulkPut(createStarterRules());
  });
  await updatePreferences({ ...preferenceOverrides, onboardingCompleted: true });
}

/** Creates the preferences row if missing without touching any other table. */
export async function ensurePreferences(): Promise<UserPreferences> {
  const db = getDb();
  const existing = await db.preferences.get("default");
  if (existing) return existing;
  const defaults = createDefaultPreferences();
  await db.preferences.put(defaults);
  return getPreferences();
}

/** Timestamp helper shared by loaders. */
export function loaderStamp(): string {
  return nowIso();
}
