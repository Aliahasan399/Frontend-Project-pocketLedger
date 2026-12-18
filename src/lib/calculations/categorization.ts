import type { CategorizationRule, Category, MatchField, MatchType, TransactionType } from "@/types/domain";

export interface CategorySuggestion {
  ruleId: string;
  ruleName: string;
  categoryId: string;
  /** Human-readable explanation shown next to the suggested category. */
  reason: string;
}

const FIELD_LABELS: Record<MatchField, string> = {
  merchant: "merchant",
  description: "description",
  either: "merchant or description",
};

const MATCH_LABELS: Record<MatchType, string> = {
  contains: "contains",
  equals: "is exactly",
  starts_with: "starts with",
};

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function matches(value: string, matchingType: MatchType, needle: string): boolean {
  const haystack = normalize(value);
  if (!haystack) return false;
  switch (matchingType) {
    case "equals":
      return haystack === needle;
    case "starts_with":
      return haystack.startsWith(needle);
    case "contains":
    default:
      return haystack.includes(needle);
  }
}

/**
 * Deterministic, rule-based categorization. Rules are sorted by ascending
 * priority (lower number wins) and then by name for a stable tie-break. Only
 * rules whose category matches the transaction's income/expense direction
 * are considered.
 */
export function suggestCategory(
  input: { merchant: string; description: string; type: TransactionType },
  rules: CategorizationRule[],
  categories: Category[],
): CategorySuggestion | null {
  if (input.type === "transfer") return null;
  const direction = input.type === "income" ? "income" : "expense";
  const categoryById = new Map(categories.map((category) => [category.id, category]));

  const ordered = [...rules]
    .filter((rule) => rule.enabled)
    .filter((rule) => categoryById.get(rule.categoryId)?.type === direction)
    .sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));

  for (const rule of ordered) {
    const needle = normalize(rule.matchingValue);
    if (!needle) continue;
    let matchedField: "merchant" | "description" | null = null;
    if ((rule.field === "merchant" || rule.field === "either") && matches(input.merchant, rule.matchingType, needle)) {
      matchedField = "merchant";
    } else if ((rule.field === "description" || rule.field === "either") && matches(input.description, rule.matchingType, needle)) {
      matchedField = "description";
    }
    if (matchedField) {
      return {
        ruleId: rule.id,
        ruleName: rule.name,
        categoryId: rule.categoryId,
        reason: `Rule “${rule.name}”: ${FIELD_LABELS[rule.field === "either" ? "either" : matchedField]} ${MATCH_LABELS[rule.matchingType]} “${rule.matchingValue}”`,
      };
    }
  }
  return null;
}

/** Validates a candidate rule value so empty or regex-like input cannot break matching. */
export function sanitizeRuleValue(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/** True when a single rule matches a transaction's text fields. */
export function ruleMatchesTransaction(
  rule: Pick<CategorizationRule, "field" | "matchingType" | "matchingValue">,
  tx: { merchant: string; description: string },
): boolean {
  const needle = normalize(rule.matchingValue);
  if (!needle) return false;
  if (rule.field === "merchant") return matches(tx.merchant, rule.matchingType, needle);
  if (rule.field === "description") return matches(tx.description, rule.matchingType, needle);
  return matches(tx.merchant, rule.matchingType, needle) || matches(tx.description, rule.matchingType, needle);
}
