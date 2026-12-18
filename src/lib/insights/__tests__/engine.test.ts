import { describe, expect, it } from "vitest";
import { createDefaultPreferences } from "@/lib/db/defaults";
import { buildDemoDataset } from "@/lib/seed/scenarios";
import type { AppData } from "@/lib/db/app-data";
import { resolvePeriod } from "@/lib/dates/periods";
import { buildInsights, buildMonthForecast, detectSpendingAnomalies } from "@/lib/insights/engine";
import { createConversionContext } from "@/lib/calculations/currency";
import { summarizeCashFlow } from "@/lib/calculations/transactions";
import { addDays } from "date-fns";
import { toIsoDate } from "@/lib/formatting/date";
import { makeCategory, makeTransaction } from "@/test/fixtures";

const NOW = new Date(2026, 11, 18, 10, 0, 0); // 18 Dec 2026

function emptyData(now: Date): AppData {
  return {
    preferences: createDefaultPreferences({ onboardingCompleted: true, createdAt: now.toISOString(), updatedAt: now.toISOString() }),
    accounts: [],
    categories: [],
    transactions: [],
    budgets: [],
    recurringPayments: [],
    savingsGoals: [],
    savingsContributions: [],
    categorizationRules: [],
    notifications: [],
    exchangeRates: [],
    reminders: [],
  };
}

function salaried(now: Date): AppData {
  const dataset = buildDemoDataset("salaried", now);
  return { preferences: emptyData(now).preferences, ...dataset };
}

describe("insights engine", () => {
  it("derives explainable insights from the salaried demo without inventing facts", () => {
    const data = salaried(NOW);
    const range = resolvePeriod("this-month", undefined, NOW);
    const insights = buildInsights(data, range, NOW);

    expect(insights.length).toBeGreaterThan(0);
    for (const insight of insights) {
      expect(insight.title.trim().length).toBeGreaterThan(5);
      expect(insight.description.trim().length).toBeGreaterThan(5);
      expect(insight.reason.length).toBeGreaterThan(20);
    }
    // Strong income against modest spending yields a savings-rate observation.
    expect(insights.some((insight) => insight.id === "savings-rate")).toBe(true);
    // The demo calibrates one exceeded and one near-limit budget.
    expect(insights.some((insight) => insight.id.startsWith("budget-") && insight.severity === "critical")).toBe(true);
    expect(insights.some((insight) => insight.id.startsWith("budget-") && insight.severity === "warning")).toBe(true);
    // Ordered by severity: critical items come before neutral ones.
    const order: Record<string, number> = { critical: 0, warning: 1, positive: 2, neutral: 3 };
    const severities = insights.map((insight) => order[insight.severity]);
    expect(severities).toEqual([...severities].sort((a, b) => a - b));
  });

  it("returns nothing when there is no activity to analyse", () => {
    const data = emptyData(NOW);
    const range = resolvePeriod("this-month", undefined, NOW);
    expect(buildInsights(data, range, NOW)).toEqual([]);
  });

  it("does not invent a category trend when the previous period is empty", () => {
    const data = emptyData(NOW);
    const food = makeCategory({ id: "cat-food", name: "Food & Dining" });
    data.categories = [food];
    data.transactions = [makeTransaction({ categoryId: "cat-food", amountMinor: 900_000, date: "2026-12-10" })];
    const range = resolvePeriod("custom", { start: "2026-12-01", end: "2026-12-18" }, NOW);
    const insights = buildInsights(data, range, NOW);
    expect(insights.some((insight) => insight.id.startsWith("category-change"))).toBe(false);
    // It still reports the largest category, with its arithmetic.
    const largest = insights.find((insight) => insight.id.startsWith("largest-category"));
    expect(largest?.amountMinor).toBe(900_000);
    expect(largest?.reason).toContain("Category share");
  });
});

describe("month-end forecast", () => {
  it("separates actuals, scheduled bills, and variable spending", () => {
    const data = salaried(NOW);
    const forecast = buildMonthForecast(data, NOW);
    const context = createConversionContext(data.exchangeRates, data.preferences.baseCurrency);
    const actual = summarizeCashFlow(data.transactions, { start: "2026-12-01", end: "2026-12-18" }, context);

    expect(forecast.actualIncomeMinor).toBe(actual.incomeMinor);
    expect(forecast.actualExpensesMinor).toBe(actual.expensesMinor);
    expect(forecast.daysInMonth).toBe(31);
    expect(forecast.remainingDays).toBe(13);
    expect(forecast.scheduledExpensesMinor).toBeGreaterThan(0);
    expect(forecast.projectedIncomeMinor).toBe(forecast.actualIncomeMinor + forecast.scheduledIncomeMinor);
    expect(forecast.projectedExpensesMinor).toBe(
      forecast.actualExpensesMinor + forecast.scheduledExpensesMinor + forecast.projectedVariableMinor,
    );
    expect(forecast.projectedNetMinor).toBe(forecast.projectedIncomeMinor - forecast.projectedExpensesMinor);
    expect(forecast.hasEnoughHistory).toBe(true);
    expect(forecast.assumptions.length).toBeGreaterThanOrEqual(3);
    expect(forecast.assumptions.join(" ")).toMatch(/estimate/i);
  });

  it("handles an empty ledger without dividing by zero", () => {
    const forecast = buildMonthForecast(emptyData(NOW), NOW);
    expect(forecast.projectedIncomeMinor).toBe(0);
    expect(forecast.projectedExpensesMinor).toBe(0);
    expect(forecast.variableAverageDailyMinor).toBe(0);
    expect(forecast.hasEnoughHistory).toBe(false);
  });
});

describe("spending anomaly detection", () => {
  function dataWith(transactions: AppData["transactions"]): AppData {
    const data = emptyData(NOW);
    data.categories = [makeCategory({ id: "cat-food", name: "Food & Dining" })];
    data.transactions = transactions;
    return data;
  }

  it("flags an unusually large expense when enough category history exists", () => {
    const baseline = Array.from({ length: 7 }, (_, index) =>
      makeTransaction({
        id: `base-${index}`,
        categoryId: "cat-food",
        amountMinor: 500_00 + index * 10_00,
        date: toIsoDate(addDays(NOW, -40 - index * 5)),
      }),
    );
    const outlier = makeTransaction({ id: "big", categoryId: "cat-food", amountMinor: 5000_00, date: toIsoDate(addDays(NOW, -2)) });
    const anomalies = detectSpendingAnomalies(dataWith([...baseline, outlier]), NOW);
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0].transaction.id).toBe("big");
    expect(anomalies[0].ratio).toBeGreaterThan(8);
    expect(anomalies[0].reason).toMatch(/median/);
  });

  it("ignores categories with fewer than six earlier expenses", () => {
    const baseline = Array.from({ length: 4 }, (_, index) =>
      makeTransaction({
        id: `small-${index}`,
        categoryId: "cat-food",
        amountMinor: 500_00,
        date: toIsoDate(addDays(NOW, -40 - index * 5)),
      }),
    );
    const outlier = makeTransaction({ id: "big", categoryId: "cat-food", amountMinor: 9000_00, date: toIsoDate(addDays(NOW, -1)) });
    expect(detectSpendingAnomalies(dataWith([...baseline, outlier]), NOW)).toEqual([]);
  });

  it("does not flag ordinary expenses inside the normal range", () => {
    const baseline = Array.from({ length: 8 }, (_, index) =>
      makeTransaction({
        id: `base-${index}`,
        categoryId: "cat-food",
        amountMinor: 500_00 + (index % 2) * 60_00,
        date: toIsoDate(addDays(NOW, -45 - index * 5)),
      }),
    );
    const normal = makeTransaction({ id: "normal", categoryId: "cat-food", amountMinor: 560_00, date: toIsoDate(addDays(NOW, -1)) });
    expect(detectSpendingAnomalies(dataWith([...baseline, normal]), NOW)).toEqual([]);
  });
});
