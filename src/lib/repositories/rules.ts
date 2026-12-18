import { getDb } from "@/lib/db/database";
import { categorizationRuleSchema } from "@/lib/db/schemas";
import { DomainError } from "@/lib/errors";
import { newId, nowIso } from "@/lib/utils";
import type { CategorizationRule, MatchField, MatchType } from "@/types/domain";
import { ruleMatchesTransaction, sanitizeRuleValue } from "@/lib/calculations/categorization";
import { assertValid } from "@/lib/repositories/validation";

export interface RuleInput {
  name: string;
  field: MatchField;
  matchingType: MatchType;
  matchingValue: string;
  categoryId: string;
  priority: number;
  enabled: boolean;
}

async function validateRule(input: RuleInput): Promise<RuleInput> {
  const db = getDb();
  const category = await db.categories.get(input.categoryId);
  if (!category) throw new DomainError("NOT_FOUND", "The selected category does not exist.");
  if (category.type !== "expense" && category.type !== "income") {
    throw new DomainError("VALIDATION_FAILED", "Rules can only point to expense or income categories.");
  }
  const value = sanitizeRuleValue(input.matchingValue);
  if (!value) throw new DomainError("VALIDATION_FAILED", "Enter the text the rule should look for.");
  return { ...input, matchingValue: value, priority: Math.max(0, Math.round(input.priority)) };
}

export async function createRule(input: RuleInput): Promise<CategorizationRule> {
  const db = getDb();
  const valid = await validateRule(input);
  const timestamp = nowIso();
  const rule = assertValid(categorizationRuleSchema, {
    id: newId("rule"),
    ...valid,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  await db.categorizationRules.add(rule);
  return rule;
}

export async function updateRule(id: string, input: RuleInput): Promise<CategorizationRule> {
  const db = getDb();
  const current = await db.categorizationRules.get(id);
  if (!current) throw new DomainError("NOT_FOUND", "That rule no longer exists.");
  const valid = await validateRule(input);
  const rule = assertValid(categorizationRuleSchema, {
    ...current,
    ...valid,
    id,
    createdAt: current.createdAt,
    updatedAt: nowIso(),
  });
  await db.categorizationRules.put(rule);
  return rule;
}

export async function deleteRule(id: string): Promise<void> {
  const db = getDb();
  await db.categorizationRules.delete(id);
}

/**
 * Applies one rule to existing transactions. By default only uncategorized
 * transactions are touched; `overwrite` must be an explicit user choice so
 * manually chosen categories are never silently replaced.
 */
export async function applyRuleToExisting(
  ruleId: string,
  options: { overwrite?: boolean } = {},
): Promise<number> {
  const db = getDb();
  const rule = await db.categorizationRules.get(ruleId);
  if (!rule) throw new DomainError("NOT_FOUND", "That rule no longer exists.");
  const category = await db.categories.get(rule.categoryId);
  if (!category) throw new DomainError("NOT_FOUND", "The rule's category no longer exists.");

  const candidates = await db.transactions.toArray();
  const updated: string[] = [];
  const timestamp = nowIso();
  const next = candidates
    .filter((tx) => {
      if (tx.type === "transfer") return false;
      const direction = tx.type === "income" ? "income" : "expense";
      if (category.type !== direction) return false;
      if (!options.overwrite && tx.categoryId !== null) return false;
      return ruleMatchesTransaction(rule, tx);
    })
    .map((tx) => {
      updated.push(tx.id);
      return { ...tx, categoryId: rule.categoryId, updatedAt: timestamp };
    });
  if (next.length > 0) await db.transactions.bulkPut(next);
  return updated.length;
}
