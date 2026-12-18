import { addMonths } from "date-fns";
import { describe, expect, it } from "vitest";
import { calculateGoalProgress, summarizeGoals } from "@/lib/calculations/goals";
import { ruleMatchesTransaction, sanitizeRuleValue, suggestCategory } from "@/lib/calculations/categorization";
import { toIsoDate } from "@/lib/formatting/date";
import type { CategorizationRule } from "@/types/domain";
import { makeCategory, makeContribution, makeGoal } from "@/test/fixtures";

const NOW = new Date(2026, 0, 10);

describe("savings goal calculations", () => {
  it("derives progress purely from the contribution ledger", () => {
    const goal = makeGoal({ id: "goal-1", targetAmountMinor: 10_000_000, monthlyContributionMinor: 1_000_000 });
    const contributions = [makeContribution("goal-1", 3_000_000), makeContribution("goal-1", 2_000_000), makeContribution("other", 9_000_000)];
    const progress = calculateGoalProgress(goal, contributions, NOW);
    expect(progress.savedMinor).toBe(5_000_000);
    expect(progress.remainingMinor).toBe(5_000_000);
    expect(progress.progressPercent).toBe(50);
    expect(progress.barPercent).toBe(50);
    expect(progress.contributionCount).toBe(2);
    expect(progress.estimatedCompletionDate).toBe(toIsoDate(addMonths(NOW, 5)));
    expect(progress.isComplete).toBe(false);
  });

  it("handles over-funded and completed goals", () => {
    const goal = makeGoal({ id: "goal-2", targetAmountMinor: 10_000_000, monthlyContributionMinor: 1_000_000 });
    const progress = calculateGoalProgress(goal, [makeContribution("goal-2", 12_000_000)], NOW);
    expect(progress.isComplete).toBe(true);
    expect(progress.effectiveStatus).toBe("completed");
    expect(progress.progressPercent).toBe(120);
    expect(progress.barPercent).toBe(100);
    expect(progress.remainingMinor).toBe(0);
    expect(progress.estimatedCompletionDate).toBe("2026-01-10");
  });

  it("computes the required monthly amount for a future target date", () => {
    const goal = makeGoal({
      id: "goal-3",
      targetAmountMinor: 10_000_000,
      targetDate: "2026-07-10",
      monthlyContributionMinor: null,
    });
    const progress = calculateGoalProgress(goal, [makeContribution("goal-3", 2_000_000)], NOW);
    // 181 days ÷ 30.4375 = 5.9466 months; 8,000,000 minor ÷ 5.9466 = 1,345,300 minor
    expect(progress.monthsRemaining).toBeCloseTo(5.9466, 3);
    expect(progress.requiredMonthlyMinor).toBeGreaterThan(1_300_000);
    expect(progress.requiredMonthlyMinor).toBeLessThan(1_400_000);
    expect(progress.estimatedCompletionDate).toBeNull(); // no monthly contribution set
  });

  it("flags overdue target dates without inventing a monthly target", () => {
    const goal = makeGoal({ id: "goal-4", targetAmountMinor: 5_000_000, targetDate: "2025-12-01" });
    const progress = calculateGoalProgress(goal, [], NOW);
    expect(progress.isTargetOverdue).toBe(true);
    expect(progress.requiredMonthlyMinor).toBeNull();
    expect(progress.monthsRemaining).toBeNull();
  });

  it("survives zero targets and missing contributions", () => {
    const goal = makeGoal({ id: "goal-5", targetAmountMinor: 0 });
    const progress = calculateGoalProgress(goal, [], NOW);
    expect(progress.progressPercent).toBe(0);
    expect(progress.barPercent).toBe(0);
    expect(progress.isComplete).toBe(false);
  });

  it("summarises active goals and ignores archived ones", () => {
    const active = makeGoal({ id: "g-a", targetAmountMinor: 10_000_000 });
    const archived = makeGoal({ id: "g-b", targetAmountMinor: 5_000_000, status: "archived" });
    const summary = summarizeGoals(
      [active, archived],
      [makeContribution("g-a", 1_000_000), makeContribution("g-b", 5_000_000)],
      NOW,
    );
    expect(summary.rows).toHaveLength(1);
    expect(summary.totalTarget).toBe(10_000_000);
    expect(summary.totalSaved).toBe(1_000_000);
    expect(summary.overallPercent).toBe(10);
    expect(summary.completedCount).toBe(0);
  });
});

describe("rule-based categorization", () => {
  const categories = [
    makeCategory({ id: "cat-transport", name: "Transportation", type: "expense" }),
    makeCategory({ id: "cat-subs", name: "Subscriptions", type: "expense" }),
    makeCategory({ id: "cat-salary", name: "Salary", type: "income" }),
  ];
  const stamp = "2026-01-01T00:00:00.000Z";
  const rule = (overrides: Partial<CategorizationRule> = {}): CategorizationRule => ({
    id: "rule-1",
    name: "Rule",
    field: "merchant",
    matchingType: "contains",
    matchingValue: "uber",
    categoryId: "cat-transport",
    priority: 10,
    enabled: true,
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  });

  it("matches substrings case-insensitively and explains the suggestion", () => {
    const suggestion = suggestCategory(
      { merchant: "Uber Trip", description: "Airport ride", type: "expense" },
      [rule({ name: "Uber rides" })],
      categories,
    );
    expect(suggestion).toMatchObject({ ruleId: "rule-1", categoryId: "cat-transport", ruleName: "Uber rides" });
    expect(suggestion?.reason).toContain("Uber rides");
    expect(suggestion?.reason).toContain("merchant contains “uber”");
  });

  it("honours priority, then rule name for ties", () => {
    const rules = [
      rule({ id: "low", name: "Later", priority: 20, categoryId: "cat-subs" }),
      rule({ id: "high", name: "First", priority: 5, categoryId: "cat-transport" }),
    ];
    expect(suggestCategory({ merchant: "Uber", description: "", type: "expense" }, rules, categories)?.ruleId).toBe("high");
    const tie = [rule({ id: "b", name: "Beta", priority: 5 }), rule({ id: "a", name: "Alpha", priority: 5 })];
    expect(suggestCategory({ merchant: "Uber", description: "", type: "expense" }, tie, categories)?.ruleId).toBe("a");
  });

  it("supports exact, starts_with, and contains matching modes", () => {
    const tx = { merchant: "Uber Eats", description: "Dinner", type: "expense" as const };
    expect(suggestCategory(tx, [rule({ matchingType: "equals" })], categories)).toBeNull();
    expect(suggestCategory(tx, [rule({ matchingType: "starts_with" })], categories)?.ruleId).toBe("rule-1");
    expect(suggestCategory({ ...tx, merchant: "My Uber" }, [rule({ matchingType: "starts_with" })], categories)).toBeNull();
    expect(suggestCategory({ ...tx, merchant: "My Uber" }, [rule({ matchingType: "contains" })], categories)).not.toBeNull();
  });

  it("respects which field a rule targets and the 'either' option", () => {
    const input = { merchant: "Corner Shop", description: "Netflix gift card", type: "expense" as const };
    const byMerchant = rule({ field: "merchant", matchingValue: "netflix", categoryId: "cat-subs" });
    const byDescription = rule({ field: "description", matchingValue: "netflix", categoryId: "cat-subs" });
    const either = rule({ field: "either", matchingValue: "netflix", categoryId: "cat-subs" });
    expect(suggestCategory(input, [byMerchant], categories)).toBeNull();
    expect(suggestCategory(input, [byDescription], categories)?.categoryId).toBe("cat-subs");
    expect(suggestCategory(input, [either], categories)?.categoryId).toBe("cat-subs");
  });

  it("ignores disabled rules, missing categories, and mismatched income/expense direction", () => {
    const input = { merchant: "Uber", description: "", type: "expense" as const };
    expect(suggestCategory(input, [rule({ enabled: false })], categories)).toBeNull();
    expect(suggestCategory(input, [rule({ categoryId: "ghost" })], categories)).toBeNull();
    expect(suggestCategory(input, [rule({ categoryId: "cat-salary" })], categories)).toBeNull();
    expect(suggestCategory(input, [rule()], categories)?.categoryId).toBe("cat-transport");
  });

  it("never categorizes transfers and ignores empty rule values", () => {
    expect(suggestCategory({ merchant: "Uber", description: "", type: "transfer" }, [rule()], categories)).toBeNull();
    expect(suggestCategory({ merchant: "Uber", description: "", type: "expense" }, [rule({ matchingValue: "   " })], categories)).toBeNull();
  });

  it("normalizes rule values and evaluates raw transactions", () => {
    expect(sanitizeRuleValue("  uber   eats ")).toBe("uber eats");
    expect(ruleMatchesTransaction(rule({ matchingValue: "uber eats" }), { merchant: "Uber   Eats", description: "" })).toBe(true);
    expect(ruleMatchesTransaction(rule({ matchingValue: "lyft" }), { merchant: "Uber", description: "Lyft refund" })).toBe(false);
  });
});
