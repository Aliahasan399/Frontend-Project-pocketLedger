import { getDb } from "@/lib/db/database";
import { budgetSchema } from "@/lib/db/schemas";
import { DomainError } from "@/lib/errors";
import { newId, nowIso } from "@/lib/utils";
import type { Budget, BudgetPeriod, CurrencyCode } from "@/types/domain";
import { assertValid } from "@/lib/repositories/validation";

export interface BudgetInput {
  name: string;
  amountMinor: number;
  currency: CurrencyCode;
  categoryId: string | null;
  period: BudgetPeriod;
  startDate: string;
  endDate?: string | null;
  warningThreshold: number;
}

async function validateReferences(input: BudgetInput): Promise<void> {
  const db = getDb();
  if (input.categoryId) {
    const category = await db.categories.get(input.categoryId);
    if (!category) throw new DomainError("NOT_FOUND", "The selected category does not exist.");
    if (category.type !== "expense") {
      throw new DomainError("VALIDATION_FAILED", "Budgets track spending, so choose an expense category or an overall limit.");
    }
  }
}

function normalizeBudgetInput(input: BudgetInput): BudgetInput {
  return {
    ...input,
    endDate: input.period === "custom" ? (input.endDate ?? null) : null,
  };
}

export async function createBudget(input: BudgetInput): Promise<Budget> {
  const db = getDb();
  const normalized = normalizeBudgetInput(input);
  await validateReferences(normalized);
  const timestamp = nowIso();
  const budget = assertValid(budgetSchema, {
    id: newId("bud"),
    ...normalized,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  await db.budgets.add(budget);
  return budget;
}

export async function updateBudget(id: string, input: BudgetInput): Promise<Budget> {
  const db = getDb();
  const current = await db.budgets.get(id);
  if (!current) throw new DomainError("NOT_FOUND", "That budget no longer exists.");
  const normalized = normalizeBudgetInput(input);
  await validateReferences(normalized);
  const budget = assertValid(budgetSchema, {
    ...current,
    ...normalized,
    id,
    createdAt: current.createdAt,
    updatedAt: nowIso(),
  });
  await db.budgets.put(budget);
  return budget;
}

export async function deleteBudget(id: string): Promise<void> {
  const db = getDb();
  await db.budgets.delete(id);
}
