import { getDb } from "@/lib/db/database";
import { createDefaultPreferences } from "@/lib/db/defaults";
import { preferencesSchema } from "@/lib/db/schemas";
import { DomainError } from "@/lib/errors";
import { nowIso } from "@/lib/utils";
import type { UserPreferences } from "@/types/domain";
import { assertValid } from "@/lib/repositories/validation";

export const DEFAULT_PREFERENCES_ID = "default";

/** Returns the single preferences row, creating defaults on first run. */
export async function getPreferences(): Promise<UserPreferences> {
  const db = getDb();
  const existing = await db.preferences.get(DEFAULT_PREFERENCES_ID);
  if (existing) return existing;
  const defaults = createDefaultPreferences();
  await db.preferences.put(defaults);
  return defaults;
}

export type PreferencesPatch = Partial<Omit<UserPreferences, "id" | "createdAt" | "notifications">> & {
  notifications?: Partial<UserPreferences["notifications"]>;
};

export async function updatePreferences(patch: PreferencesPatch): Promise<UserPreferences> {
  const db = getDb();
  const current = await getPreferences();
  const merged: UserPreferences = {
    ...current,
    ...patch,
    notifications: { ...current.notifications, ...(patch.notifications ?? {}) },
    id: "default",
    createdAt: current.createdAt,
    updatedAt: nowIso(),
  };
  const valid = assertValid(preferencesSchema, merged);
  await db.preferences.put(valid);
  return valid;
}

/** Ensures the default category list exists (used when an empty workspace starts). */
export async function ensureBaseCategories(): Promise<void> {
  const db = getDb();
  const count = await db.categories.count();
  if (count > 0) return;
  const { createDefaultCategories, createStarterRules } = await import("@/lib/db/defaults");
  await db.transaction("rw", db.categories, db.categorizationRules, async () => {
    if ((await db.categories.count()) > 0) return;
    await db.categories.bulkPut(createDefaultCategories());
    if ((await db.categorizationRules.count()) === 0) {
      await db.categorizationRules.bulkPut(createStarterRules());
    }
  });
}

export async function deletePreferences(): Promise<void> {
  const db = getDb();
  if (!(await db.preferences.get(DEFAULT_PREFERENCES_ID))) {
    throw new DomainError("NOT_FOUND", "Preferences not found.");
  }
  await db.preferences.delete(DEFAULT_PREFERENCES_ID);
}
