import { describe, expect, it } from "vitest";
import {
  buildBudgetRecommendations,
  calculateBudgetProgress,
  calculateBudgetSpending,
  getBudgetWindow,
  getPreviousBudgetWindow,
} from "@/lib/calculations/budgets";
import { createConversionContext } from "@/lib/calculations/currency";
import { makeBudget, makeRate, makeTransaction } from "@/test/fixtures";

const MARCH = new Date(2026, 2, 15);
const NO_CONVERT = createConversionContext([], "BDT");

describe("budget windows", () => {
  it("uses the calendar month for monthly budgets", () => {
    const budget = makeBudget({ startDate: "2026-01-15", categoryId: null });
    const window = getBudgetWindow(budget, MARCH);
    expect(window).toMatchObject({ start: "2026-03-01", end: "2026-03-31", label: "March 2026" });
    const previous = getPreviousBudgetWindow(budget, window!);
    expect(previous).toMatchObject({ start: "2026-02-01", end: "2026-02-28" });
  });

  it("is inactive before its starting month", () => {
    const budget = makeBudget({ startDate: "2026-04-01" });
    expect(getBudgetWindow(budget, MARCH)).toBeNull();
  });

  it("anchors weekly budgets to the start date in 7-day blocks", () => {
    const budget = makeBudget({ period: "weekly", startDate: "2026-03-04" });
    const window = getBudgetWindow(budget, new Date(2026, 2, 15));
    expect(window).toMatchObject({ start: "2026-03-11", end: "2026-03-17" });
    expect(getPreviousBudgetWindow(budget, window!)).toMatchObject({ start: "2026-03-04", end: "2026-03-10" });
    expect(getBudgetWindow(budget, new Date(2026, 2, 3))).toBeNull();
  });

  it("limits custom budgets to their fixed dates", () => {
    const budget = makeBudget({ period: "custom", startDate: "2026-03-01", endDate: "2026-03-10" });
    expect(getBudgetWindow(budget, new Date(2026, 2, 5))).toMatchObject({ start: "2026-03-01", end: "2026-03-10" });
    expect(getBudgetWindow(budget, new Date(2026, 2, 11))).toBeNull();
  });
});

describe("budget progress", () => {
  const budget = makeBudget({ id: "bud-food", categoryId: "cat-food", amountMinor: 1_000_000, warningThreshold: 80 });

  const transactions = [
    makeTransaction({ type: "expense", amountMinor: 500_000, categoryId: "cat-food", date: "2026-03-05" }),
    makeTransaction({ type: "refund", amountMinor: 100_000, categoryId: "cat-food", date: "2026-03-06" }),
    makeTransaction({ type: "expense", amountMinor: 200_000, categoryId: "cat-transport", date: "2026-03-07" }),
    makeTransaction({ type: "income", amountMinor: 9_000_000, categoryId: "cat-salary", date: "2026-03-01" }),
    makeTransaction({
      type: "transfer",
      amountMinor: 5_000_000,
      categoryId: "cat-food",
      transferAccountId: "acc-savings",
      date: "2026-03-02",
    }),
    makeTransaction({ type: "expense", amountMinor: 300_000, categoryId: "cat-food", date: "2026-02-20" }),
  ];

  it("counts only matching expenses net of refunds in the window", () => {
    const progress = calculateBudgetProgress(budget, transactions, MARCH, NO_CONVERT.convert);
    expect(progress.spentMinor).toBe(400_000);
    expect(progress.remainingMinor).toBe(600_000);
    expect(progress.percentUsed).toBeCloseTo(40);
    expect(progress.status).toBe("on-track");
    expect(progress.hasSpending).toBe(true);
    expect(progress.transactionCount).toBe(2);
  });

  it("reports a warning at the configured threshold and exceeded above 100%", () => {
    const warning = calculateBudgetProgress(
      budget,
      [makeTransaction({ amountMinor: 850_000, categoryId: "cat-food", date: "2026-03-05" })],
      MARCH,
      NO_CONVERT.convert,
    );
    expect(warning.status).toBe("warning");

    const exceeded = calculateBudgetProgress(
      budget,
      [makeTransaction({ amountMinor: 1_200_000, categoryId: "cat-food", date: "2026-03-05" })],
      MARCH,
      NO_CONVERT.convert,
    );
    expect(exceeded.status).toBe("exceeded");
    expect(exceeded.remainingMinor).toBe(-200_000);
  });

  it("respects a custom warning threshold", () => {
    const strict = makeBudget({ categoryId: "cat-food", amountMinor: 1_000_000, warningThreshold: 30 });
    const progress = calculateBudgetProgress(
      strict,
      [makeTransaction({ amountMinor: 400_000, categoryId: "cat-food", date: "2026-03-05" })],
      MARCH,
      NO_CONVERT.convert,
    );
    expect(progress.status).toBe("warning");
  });

  it("keeps zero-spending budgets honest", () => {
    const progress = calculateBudgetProgress(budget, [], MARCH, NO_CONVERT.convert);
    expect(progress.spentMinor).toBe(0);
    expect(progress.percentUsed).toBe(0);
    expect(progress.hasSpending).toBe(false);
    expect(progress.status).toBe("on-track");
  });

  it("treats overall budgets (no category) as the sum of every expense category", () => {
    const overall = makeBudget({ categoryId: null, amountMinor: 5_000_000 });
    const progress = calculateBudgetProgress(overall, transactions, MARCH, NO_CONVERT.convert);
    expect(progress.spentMinor).toBe(600_000);
  });

  it("marks budgets inactive outside their lifetime", () => {
    const future = makeBudget({ startDate: "2026-05-01" });
    const progress = calculateBudgetProgress(future, transactions, MARCH, NO_CONVERT.convert);
    expect(progress.status).toBe("inactive");
    expect(progress.window).toBeNull();
  });

  it("converts foreign-currency spending into the budget currency", () => {
    const usdBudget = makeBudget({ currency: "USD", amountMinor: 10_000, categoryId: "cat-food" });
    const context = createConversionContext([makeRate("BDT", "USD", 1 / 122.5)], "USD");
    const progress = calculateBudgetProgress(
      usdBudget,
      [makeTransaction({ amountMinor: 1_225_000, currency: "BDT", categoryId: "cat-food", date: "2026-03-04" })],
      MARCH,
      context.convert,
    );
    expect(progress.spentMinor).toBe(10_000);
    expect(progress.percentUsed).toBeCloseTo(100);
    expect(progress.status).toBe("warning");
  });

  it("flags transactions in currencies that cannot be converted", () => {
    const spending = calculateBudgetSpending(
      budget,
      [makeTransaction({ amountMinor: 50_000, currency: "USD", categoryId: "cat-food", date: "2026-03-04" })],
      { start: "2026-03-01", end: "2026-03-31" },
      undefined,
    );
    expect(spending).toEqual({ spentMinor: 0, transactionCount: 0, unconvertedCount: 1 });
  });

  it("handles a zero limit without dividing by zero", () => {
    const zero = makeBudget({ categoryId: "cat-food", amountMinor: 0 });
    const progress = calculateBudgetProgress(zero, [], MARCH, undefined);
    expect(progress.percentUsed).toBeNull();
  });
});

describe("budget recommendations", () => {
  const budget = makeBudget({ id: "bud-food", categoryId: "cat-food", amountMinor: 1_000_000 });

  it("suggests action only when history supports it", () => {
    const transactions = [
      makeTransaction({ amountMinor: 600_000, categoryId: "cat-food", date: "2026-02-10" }),
      makeTransaction({ amountMinor: 800_000, categoryId: "cat-food", date: "2026-03-10" }),
    ];
    const recommendations = buildBudgetRecommendations([budget], transactions, MARCH);
    expect(recommendations).toHaveLength(1);
    expect(recommendations[0].title).toContain("up 33%");
  });

  it("does not invent a trend without a previous period baseline", () => {
    const transactions = [makeTransaction({ amountMinor: 600_000, categoryId: "cat-food", date: "2026-03-10" })];
    expect(buildBudgetRecommendations([budget], transactions, MARCH)).toEqual([]);
  });

  it("flags exceeded budgets with an explanation", () => {
    const transactions = [makeTransaction({ amountMinor: 1_300_000, categoryId: "cat-food", date: "2026-03-10" })];
    const recommendations = buildBudgetRecommendations([budget], transactions, MARCH);
    expect(recommendations[0].title).toContain("over its limit");
  });
});
