import { getDb } from "@/lib/db/database";
import { categorySchema } from "@/lib/db/schemas";
import { DomainError } from "@/lib/errors";
import { newId } from "@/lib/utils";
import type { Category, CategoryType } from "@/types/domain";
import { assertValid } from "@/lib/repositories/validation";

export interface CategoryInput {
  name: string;
  type: CategoryType;
  color: string;
  icon: string;
}

async function assertUniqueName(name: string, type: CategoryType, ignoreId?: string): Promise<void> {
  const db = getDb();
  const normalized = name.trim().toLowerCase();
  const clash = await db.categories
    .filter((category) => category.id !== ignoreId && category.type === type && category.name.trim().toLowerCase() === normalized)
    .first();
  if (clash) throw new DomainError("VALIDATION_FAILED", `A ${type} category named “${name.trim()}” already exists.`);
}

export async function createCategory(input: CategoryInput): Promise<Category> {
  const db = getDb();
  await assertUniqueName(input.name, input.type);
  const category = assertValid(categorySchema, {
    id: newId("cat"),
    name: input.name,
    type: input.type,
    color: input.color,
    icon: input.icon,
    isDefault: false,
  });
  await db.categories.add(category);
  return category;
}

export async function updateCategory(id: string, patch: Partial<CategoryInput>): Promise<Category> {
  const db = getDb();
  const current = await db.categories.get(id);
  if (!current) throw new DomainError("NOT_FOUND", "That category no longer exists.");
  const nextType = patch.type ?? current.type;
  const nextName = patch.name ?? current.name;
  if (nextType !== current.type) {
    // Changing direction would make existing transactions and rules inconsistent.
    const used =
      (await db.transactions.where("categoryId").equals(id).count()) +
      (await db.budgets.where("categoryId").equals(id).count()) +
      (await db.recurringPayments.where("categoryId").equals(id).count());
    if (used > 0) throw new DomainError("INVALID_STATE", "This category is in use, so its type cannot be changed.");
  }
  await assertUniqueName(nextName, nextType, id);
  const next = assertValid(categorySchema, { ...current, ...patch, id, type: nextType, name: nextName });
  await db.categories.put(next);
  return next;
}

export interface CategoryUsage {
  transactions: number;
  budgets: number;
  recurring: number;
  rules: number;
  total: number;
}

export async function getCategoryUsage(id: string): Promise<CategoryUsage> {
  const db = getDb();
  const [transactions, budgets, recurring, rules] = await Promise.all([
    db.transactions.where("categoryId").equals(id).count(),
    db.budgets.where("categoryId").equals(id).count(),
    db.recurringPayments.where("categoryId").equals(id).count(),
    db.categorizationRules.where("categoryId").equals(id).count(),
  ]);
  return { transactions, budgets, recurring, rules, total: transactions + budgets + recurring + rules };
}

/**
 * Deletes a category. When it is referenced anywhere, the caller must supply
 * `reassignToId` (a category of the same type) so transactions, budgets,
 * recurring payments, and rules are moved in the same atomic operation.
 */
export async function deleteCategory(id: string, reassignToId?: string): Promise<{ reassigned: number } | { deleted: true }> {
  const db = getDb();
  const current = await db.categories.get(id);
  if (!current) throw new DomainError("NOT_FOUND", "That category no longer exists.");
  const usage = await getCategoryUsage(id);
  if (usage.total === 0) {
    await db.categories.delete(id);
    return { deleted: true };
  }
  if (!reassignToId) {
    throw new DomainError(
      "CATEGORY_IN_USE",
      `“${current.name}” is used by ${usage.transactions} transactions, ${usage.budgets} budgets, ${usage.recurring} recurring items, and ${usage.rules} rules. Choose a replacement category first.`,
    );
  }
  if (reassignToId === id) throw new DomainError("VALIDATION_FAILED", "Choose a different category to reassign to.");
  const target = await db.categories.get(reassignToId);
  if (!target) throw new DomainError("NOT_FOUND", "The replacement category does not exist.");
  if (target.type !== current.type) {
    throw new DomainError("VALIDATION_FAILED", "Replacement category must have the same income/expense type.");
  }

  let reassigned = 0;
  await db.transaction(
    "rw",
    db.categories,
    db.transactions,
    db.budgets,
    db.recurringPayments,
    db.categorizationRules,
    async () => {
      const affectedTransactions = await db.transactions.where("categoryId").equals(id).toArray();
      await db.transactions.bulkPut(
        affectedTransactions.map((tx) => ({ ...tx, categoryId: reassignToId })),
      );
      reassigned = affectedTransactions.length;

      const affectedBudgets = await db.budgets.where("categoryId").equals(id).toArray();
      await db.budgets.bulkPut(affectedBudgets.map((budget) => ({ ...budget, categoryId: reassignToId })));

      const affectedRecurring = await db.recurringPayments.where("categoryId").equals(id).toArray();
      await db.recurringPayments.bulkPut(affectedRecurring.map((rule) => ({ ...rule, categoryId: reassignToId })));

      const affectedRules = await db.categorizationRules.where("categoryId").equals(id).toArray();
      await db.categorizationRules.bulkPut(affectedRules.map((rule) => ({ ...rule, categoryId: reassignToId })));

      await db.categories.delete(id);
    },
  );
  return { reassigned };
}
