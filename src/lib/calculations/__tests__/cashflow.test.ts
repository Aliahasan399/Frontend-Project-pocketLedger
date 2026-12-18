import { describe, expect, it } from "vitest";
import {
  calculateAccountActivity,
  calculateAccountBalance,
  calculateTotalBalance,
  withAccountBalances,
} from "@/lib/calculations/accounts";
import { createConversionContext } from "@/lib/calculations/currency";
import {
  buildSeries,
  categoryBreakdown,
  merchantBreakdown,
  percentChange,
  summarizeCashFlow,
  topSpendingWeekday,
} from "@/lib/calculations/transactions";
import { makeAccount, makeCategory, makeRate, makeTransaction } from "@/test/fixtures";

const RANGE = { start: "2026-03-01", end: "2026-03-31" };

describe("account balances", () => {
  const bank = makeAccount({ id: "acc-bank", openingBalanceMinor: 100_000 });
  const wallet = makeAccount({ id: "acc-wallet", type: "wallet", openingBalanceMinor: 0, name: "Wallet" });
  const transactions = [
    makeTransaction({ accountId: "acc-bank", type: "income", amountMinor: 50_000 }),
    makeTransaction({ accountId: "acc-bank", type: "expense", amountMinor: 20_000 }),
    makeTransaction({ accountId: "acc-bank", type: "refund", amountMinor: 5_000 }),
    makeTransaction({
      accountId: "acc-bank",
      type: "transfer",
      amountMinor: 30_000,
      transferAccountId: "acc-wallet",
      transferAmountMinor: 30_000,
      categoryId: null,
    }),
    makeTransaction({ accountId: "acc-wallet", type: "expense", amountMinor: 10_000 }),
  ];

  it("combines opening balance, income, refunds, expenses, and transfers", () => {
    expect(calculateAccountBalance(bank, transactions)).toBe(105_000);
    expect(calculateAccountBalance(wallet, transactions)).toBe(20_000);
  });

  it("keeps the sum of balances consistent when transfers move money between accounts", () => {
    const rows = withAccountBalances([bank, wallet], transactions);
    const total = rows.reduce((sum, row) => sum + row.balanceMinor, 0);
    // Opening 100,000 + income 50,000 − expenses 30,000 + refunds 5,000 = 125,000
    expect(total).toBe(125_000);
    expect(rows.find((row) => row.account.id === "acc-wallet")?.transactionCount).toBe(2);
  });

  it("handles cross-currency transfers using the recorded received amount", () => {
    const usd = makeAccount({ id: "acc-usd", currency: "USD", openingBalanceMinor: 0 });
    const bdt = makeAccount({ id: "acc-bdt", openingBalanceMinor: 2_000_000 });
    const transfer = makeTransaction({
      accountId: "acc-bdt",
      type: "transfer",
      amountMinor: 1_225_000,
      transferAccountId: "acc-usd",
      transferAmountMinor: 10_000,
      categoryId: null,
    });
    expect(calculateAccountBalance(bdt, [transfer])).toBe(775_000);
    expect(calculateAccountBalance(usd, [transfer])).toBe(10_000);
  });

  it("computes inflow and outflow within a range", () => {
    const activity = calculateAccountActivity(bank, transactions, RANGE);
    expect(activity.inflowMinor).toBe(55_000);
    expect(activity.outflowMinor).toBe(50_000);
    expect(activity.netMinor).toBe(5_000);
  });
});

describe("total balance across currencies", () => {
  const bdt = makeAccount({ id: "acc-bdt", openingBalanceMinor: 100_000 });
  const usd = makeAccount({ id: "acc-usd", currency: "USD", openingBalanceMinor: 10_000 });
  const archived = makeAccount({ id: "acc-old", openingBalanceMinor: 999_999, archived: true });

  it("converts foreign balances with manual rates and excludes archived accounts", () => {
    const context = createConversionContext([makeRate("USD", "BDT", 122.5)], "BDT");
    const summary = calculateTotalBalance([bdt, usd, archived], [], context);
    expect(summary.totalMinor).toBe(100_000 + 1_225_000);
    expect(summary.converted).toBe(true);
    expect(summary.unconverted).toEqual([]);
    expect(summary.byCurrency).toHaveLength(2);
  });

  it("reports currencies without a rate separately instead of adding them", () => {
    const context = createConversionContext([], "BDT");
    const summary = calculateTotalBalance([bdt, usd], [], context);
    expect(summary.totalMinor).toBe(100_000);
    expect(summary.converted).toBe(false);
    expect(summary.unconverted).toEqual([{ currency: "USD", totalMinor: 10_000 }]);
  });

  it("uses inverse rates when only the opposite pair is configured", () => {
    const contextForUsd = createConversionContext([makeRate("USD", "BDT", 122.5)], "USD");
    const summary = calculateTotalBalance([bdt, usd], [], contextForUsd);
    // 100,000 BDT ÷ 122.5 = 816.33 → 816 minor USD; + 10,000 USD minor
    expect(summary.totalMinor).toBe(10_000 + Math.round(100_000 / 122.5));
    expect(summary.unconverted).toEqual([]);
  });
});

describe("cash flow summary", () => {
  const categories = [
    makeCategory({ id: "cat-food", name: "Food & Dining" }),
    makeCategory({ id: "cat-transport", name: "Transportation" }),
    makeCategory({ id: "cat-shopping", name: "Shopping" }),
  ];
  const context = createConversionContext([makeRate("USD", "BDT", 122.5)], "BDT");
  const transactions = [
    makeTransaction({ type: "income", amountMinor: 5_000_000, categoryId: "cat-salary", date: "2026-03-01" }),
    makeTransaction({ type: "expense", amountMinor: 1_200_000, categoryId: "cat-food", date: "2026-03-05" }),
    makeTransaction({ type: "expense", amountMinor: 800_000, categoryId: "cat-transport", date: "2026-03-06" }),
    makeTransaction({ type: "refund", amountMinor: 200_000, categoryId: "cat-food", date: "2026-03-07" }),
    makeTransaction({ type: "expense", amountMinor: 100, currency: "USD", categoryId: "cat-shopping", date: "2026-03-08" }),
    makeTransaction({
      type: "transfer",
      amountMinor: 1_500_000,
      categoryId: null,
      transferAccountId: "acc-savings",
      date: "2026-03-09",
    }),
    makeTransaction({ type: "income", amountMinor: 9_900_000, date: "2026-02-28" }),
    makeTransaction({ type: "expense", amountMinor: 300_000, date: "2026-04-01", categoryId: "cat-food" }),
  ];

  it("excludes transfers and out-of-range rows, nets refunds, and converts foreign currency", () => {
    const summary = summarizeCashFlow(transactions, RANGE, context);
    expect(summary.incomeMinor).toBe(5_000_000);
    expect(summary.grossExpensesMinor).toBe(2_012_250);
    expect(summary.refundsMinor).toBe(200_000);
    expect(summary.expensesMinor).toBe(1_812_250);
    expect(summary.netMinor).toBe(3_187_750);
    expect(summary.transactionCount).toBe(5);
    expect(summary.unconvertedCount).toBe(0);
    expect(summary.savingsRate).toBeCloseTo(63.755, 2);
  });

  it("reports unconverted foreign transactions instead of counting them at face value", () => {
    const noRates = createConversionContext([], "BDT");
    const summary = summarizeCashFlow(transactions, RANGE, noRates);
    expect(summary.expensesMinor).toBe(1_800_000);
    expect(summary.unconvertedCount).toBe(1);
  });

  it("returns a null savings rate when there is no income", () => {
    const summary = summarizeCashFlow(
      [makeTransaction({ type: "expense", amountMinor: 50_000, date: "2026-03-03" })],
      RANGE,
      context,
    );
    expect(summary.savingsRate).toBeNull();
    expect(summary.netMinor).toBe(-50_000);
  });

  it("computes percentage change safely", () => {
    expect(percentChange(150, 100)).toBeCloseTo(50);
    expect(percentChange(50, 100)).toBeCloseTo(-50);
    expect(percentChange(100, 0)).toBeNull();
    expect(percentChange(-50, -100)).toBeCloseTo(50);
  });

  it("breaks spending down by category with refunds reducing the original category", () => {
    const breakdown = categoryBreakdown(transactions, RANGE, context, categories);
    expect(breakdown.map((row) => row.name)).toEqual(["Food & Dining", "Transportation", "Shopping"]);
    expect(breakdown[0].spentMinor).toBe(1_000_000);
    expect(breakdown[0].count).toBe(2);
    expect(breakdown[1].spentMinor).toBe(800_000);
    expect(breakdown[2].spentMinor).toBe(12_250);
    const shares = breakdown.reduce((sum, row) => sum + row.share, 0);
    expect(shares).toBeCloseTo(100, 5);
  });

  it("labels missing categories as Uncategorized", () => {
    const rows = categoryBreakdown(
      [makeTransaction({ type: "expense", amountMinor: 12_345, categoryId: "deleted-cat", date: "2026-03-02" })],
      RANGE,
      context,
      categories,
    );
    expect(rows[0]).toMatchObject({ categoryId: null, name: "Uncategorized", spentMinor: 12_345 });
  });

  it("ranks merchants by net spending", () => {
    const rows = merchantBreakdown(
      [
        makeTransaction({ merchant: "Shwapno", amountMinor: 100_000, date: "2026-03-02" }),
        makeTransaction({ merchant: "shwapno", amountMinor: 50_000, date: "2026-03-09" }),
        makeTransaction({ merchant: "Shwapno", type: "refund", amountMinor: 20_000, date: "2026-03-10" }),
        makeTransaction({ merchant: "Uber", amountMinor: 60_000, date: "2026-03-11", categoryId: "cat-transport" }),
        makeTransaction({ merchant: "Ignored", amountMinor: 900_000, date: "2026-02-11" }),
      ],
      RANGE,
      context,
    );
    expect(rows[0]).toMatchObject({ merchant: "Shwapno", spentMinor: 130_000, count: 3 });
    expect(rows[1]).toMatchObject({ merchant: "Uber", spentMinor: 60_000 });
  });
});

describe("time series", () => {
  const context = createConversionContext([], "BDT");
  const transactions = [
    makeTransaction({ date: "2026-03-01", type: "income", amountMinor: 100_000, categoryId: "cat-salary" }),
    makeTransaction({ date: "2026-03-10", type: "expense", amountMinor: 40_000 }),
    makeTransaction({ date: "2026-03-10", type: "refund", amountMinor: 5_000 }),
    makeTransaction({ date: "2026-03-20", type: "expense", amountMinor: 15_000 }),
    makeTransaction({ date: "2026-02-27", type: "expense", amountMinor: 9_000 }),
  ];

  it("builds daily buckets including zero-activity days", () => {
    const series = buildSeries(transactions, { start: "2026-03-01", end: "2026-03-15" }, context, "daily");
    expect(series).toHaveLength(15);
    expect(series[0]).toMatchObject({ key: "2026-03-01", incomeMinor: 100_000, expenseMinor: 0 });
    expect(series[9]).toMatchObject({ key: "2026-03-10", expenseMinor: 35_000, netMinor: -35_000 });
    expect(series[14]).toMatchObject({ key: "2026-03-15", incomeMinor: 0, expenseMinor: 0, netMinor: 0 });
  });

  it("builds weekly buckets anchored to the chosen week start", () => {
    const series = buildSeries(transactions, { start: "2026-03-01", end: "2026-03-31" }, context, "weekly", 1);
    expect(series[0].key).toBe("2026-02-23");
    // 27 February is outside the range, so the first bucket only holds 1 March income.
    expect(series[0].expenseMinor).toBe(0);
    expect(series[0].incomeMinor).toBe(100_000);
    expect(series[2].expenseMinor).toBe(35_000);
    const totalExpense = series.reduce((sum, bucket) => sum + bucket.expenseMinor, 0);
    expect(totalExpense).toBe(50_000);
  });

  it("builds monthly buckets across a year boundary", () => {
    const series = buildSeries(transactions, { start: "2026-01-15", end: "2026-03-10" }, context, "monthly");
    expect(series.map((bucket) => bucket.key)).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
    expect(series[1].expenseMinor).toBe(9_000);
    expect(series[2].incomeMinor).toBe(100_000);
  });

  it("identifies the highest spending weekday", () => {
    // 10 March 2026 is a Tuesday, 20 March 2026 is a Friday.
    const result = topSpendingWeekday(
      [
        makeTransaction({ date: "2026-03-10", amountMinor: 10_000 }),
        makeTransaction({ date: "2026-03-17", amountMinor: 20_000 }),
        makeTransaction({ date: "2026-03-20", amountMinor: 15_000 }),
      ],
      RANGE,
      context,
    );
    expect(result).toEqual({ weekday: 2, spentMinor: 30_000 });
  });
});
