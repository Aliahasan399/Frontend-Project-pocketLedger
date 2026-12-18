import { describe, expect, it } from "vitest";
import { buildDemoDataset, DEMO_SCENARIOS, type DemoScenarioId } from "@/lib/seed/scenarios";
import { createConversionContext } from "@/lib/calculations/currency";
import { calculateBudgetProgress } from "@/lib/calculations/budgets";
import { calculateAccountBalance, calculateTotalBalance } from "@/lib/calculations/accounts";
import { calculateGoalProgress } from "@/lib/calculations/goals";

const NOW = new Date(2026, 11, 18, 10, 0, 0); // 18 December 2026
const SCENARIO_IDS = DEMO_SCENARIOS.map((scenario) => scenario.id) as DemoScenarioId[];

describe("demo dataset integrity", () => {
  it("is deterministic for a fixed reference date", () => {
    const first = buildDemoDataset("salaried", NOW);
    const second = buildDemoDataset("salaried", NOW);
    expect(second).toEqual(first);
  });

  it.each(SCENARIO_IDS)("builds a consistent ledger for the %s scenario", (scenarioId) => {
    const dataset = buildDemoDataset(scenarioId, NOW);
    const accountIds = new Set(dataset.accounts.map((account) => account.id));
    const categoryIds = new Set(dataset.categories.map((category) => category.id));
    const ruleIds = new Set(dataset.recurringPayments.map((rule) => rule.id));
    const goalIds = new Set(dataset.savingsGoals.map((goal) => goal.id));

    expect(dataset.accounts.length).toBeGreaterThanOrEqual(3);
    expect(dataset.transactions.length).toBeGreaterThan(100);
    expect(dataset.budgets.length).toBeGreaterThanOrEqual(3);
    expect(dataset.savingsGoals.length).toBeGreaterThanOrEqual(2);

    const months = new Set<string>();
    const types = new Set<string>();
    for (const tx of dataset.transactions) {
      expect(Number.isInteger(tx.amountMinor)).toBe(true);
      expect(tx.amountMinor).toBeGreaterThan(0);
      expect(accountIds.has(tx.accountId)).toBe(true);
      expect(tx.date <= "2026-12-18").toBe(true);
      expect(tx.id.startsWith("demo-tx-")).toBe(true);
      months.add(tx.date.slice(0, 7));
      types.add(tx.type);

      if (tx.type === "transfer") {
        expect(tx.categoryId).toBeNull();
        expect(tx.transferAccountId && accountIds.has(tx.transferAccountId)).toBe(true);
        expect(tx.transferAccountId).not.toBe(tx.accountId);
      } else {
        expect(tx.transferAccountId ?? null).toBeNull();
        if (tx.categoryId) expect(categoryIds.has(tx.categoryId)).toBe(true);
      }
      if (tx.recurringRuleId) expect(ruleIds.has(tx.recurringRuleId)).toBe(true);
    }
    expect(months.size).toBe(6);
    expect([...types].sort()).toEqual(["expense", "income", "refund", "transfer"]);

    for (const rule of dataset.recurringPayments) {
      expect(accountIds.has(rule.accountId)).toBe(true);
      expect(rule.nextDueDate >= "2026-12-18").toBe(true);
      expect(rule.startDate <= rule.nextDueDate).toBe(true);
      if (rule.type === "expense") expect(rule.categoryId && categoryIds.has(rule.categoryId)).toBe(true);
    }

    for (const budget of dataset.budgets) {
      expect(budget.amountMinor).toBeGreaterThan(0);
      if (budget.categoryId) expect(categoryIds.has(budget.categoryId)).toBe(true);
    }
    for (const goal of dataset.savingsGoals) {
      expect(goalIds.has(goal.id)).toBe(true);
      expect(goal.targetAmountMinor).toBeGreaterThan(0);
    }
    for (const contribution of dataset.savingsContributions) {
      expect(goalIds.has(contribution.goalId)).toBe(true);
    }
    // No demo goal should already be complete.
    for (const goal of dataset.savingsGoals) {
      const progress = calculateGoalProgress(goal, dataset.savingsContributions, NOW);
      expect(progress.isComplete).toBe(false);
      expect(progress.savedMinor).toBeGreaterThan(0);
    }
  });

  it("calibrates the salaried scenario to show every budget state", () => {
    const dataset = buildDemoDataset("salaried", NOW);
    const context = createConversionContext(dataset.exchangeRates, "BDT");
    const statuses = dataset.budgets.map(
      (budget) => calculateBudgetProgress(budget, dataset.transactions, NOW, context.convert).status,
    );
    expect(statuses).toContain("warning");
    expect(statuses).toContain("exceeded");
    expect(statuses).toContain("on-track");
    // The overall budget is the last one and should still be on track.
    expect(statuses[statuses.length - 1]).toBe("on-track");
  });

  it("keeps account balances positive and converts USD with the manual demo rate", () => {
    const dataset = buildDemoDataset("salaried", NOW);
    for (const account of dataset.accounts) {
      expect(calculateAccountBalance(account, dataset.transactions)).toBeGreaterThan(0);
    }
    const context = createConversionContext(dataset.exchangeRates, "BDT");
    const totals = calculateTotalBalance(dataset.accounts, dataset.transactions, context);
    expect(totals.unconverted).toEqual([]);
    expect(totals.converted).toBe(true);
    expect(totals.byCurrency.map((row) => row.currency)).toEqual(expect.arrayContaining(["BDT", "USD"]));
    expect(dataset.exchangeRates[0]).toMatchObject({ baseCurrency: "USD", targetCurrency: "BDT", source: "manual", rate: 122.5 });
  });

  it("includes irregular client income for freelancers and no salary schedule", () => {
    const dataset = buildDemoDataset("freelancer", NOW);
    expect(dataset.recurringPayments.some((rule) => rule.type === "income")).toBe(false);
    const income = dataset.transactions.filter((tx) => tx.type === "income");
    expect(income.length).toBeGreaterThan(10);
    const distinctAmounts = new Set(income.map((tx) => tx.amountMinor));
    expect(distinctAmounts.size).toBeGreaterThan(5);
    expect(income.some((tx) => tx.currency === "USD")).toBe(true);
  });

  it("produces different ledgers for different scenarios", () => {
    const salaried = buildDemoDataset("salaried", NOW);
    const student = buildDemoDataset("student", NOW);
    expect(salaried.transactions.length).not.toBe(student.transactions.length);
    expect(student.transactions.some((tx) => tx.categoryId === "cat-education")).toBe(true);
    expect(student.accounts.some((account) => account.currency === "USD")).toBe(false);
  });
});
