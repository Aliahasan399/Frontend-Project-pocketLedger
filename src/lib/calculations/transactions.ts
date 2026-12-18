import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isAfter,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import type { Category, Transaction } from "@/types/domain";
import type { DateRange } from "@/lib/dates/periods";
import type { ConversionContext } from "@/lib/calculations/currency";
import { toIsoDate } from "@/lib/formatting/date";

export function isInRange(date: string, range: DateRange): boolean {
  return date >= range.start && date <= range.end;
}

export function filterByRange(transactions: Transaction[], range: DateRange): Transaction[] {
  return transactions.filter((tx) => isInRange(tx.date, range));
}

export interface CashFlowSummary {
  incomeMinor: number;
  /** Net spending: gross expenses minus refunds. */
  expensesMinor: number;
  refundsMinor: number;
  grossExpensesMinor: number;
  netMinor: number;
  /** (net cash flow / income) × 100, or null when there is no income. */
  savingsRate: number | null;
  transactionCount: number;
  /** Transactions in a foreign currency with no manual rate; excluded from totals. */
  unconvertedCount: number;
}

/**
 * Income = sum of `income` transactions in range.
 * Expenses = sum of `expense` minus sum of `refund` transactions in range.
 * Net cash flow = income − net expenses. Transfers are excluded entirely.
 * Savings rate = net cash flow ÷ income × 100 (null when income is zero).
 */
export function summarizeCashFlow(
  transactions: Transaction[],
  range: DateRange,
  context: ConversionContext,
): CashFlowSummary {
  let incomeMinor = 0;
  let grossExpensesMinor = 0;
  let refundsMinor = 0;
  let transactionCount = 0;
  let unconvertedCount = 0;

  for (const tx of transactions) {
    if (tx.type === "transfer") continue;
    if (!isInRange(tx.date, range)) continue;
    transactionCount += 1;
    const converted = context.toBase(tx.amountMinor, tx.currency);
    if (converted === null) {
      unconvertedCount += 1;
      continue;
    }
    if (tx.type === "income") incomeMinor += converted;
    else if (tx.type === "expense") grossExpensesMinor += converted;
    else if (tx.type === "refund") refundsMinor += converted;
  }

  const expensesMinor = grossExpensesMinor - refundsMinor;
  const netMinor = incomeMinor - expensesMinor;
  const savingsRate = incomeMinor > 0 ? (netMinor / incomeMinor) * 100 : null;

  return {
    incomeMinor,
    expensesMinor,
    refundsMinor,
    grossExpensesMinor,
    netMinor,
    savingsRate,
    transactionCount,
    unconvertedCount,
  };
}

/** Percentage change from previous to current. Null when previous is zero. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export interface CategorySpend {
  categoryId: string | null;
  name: string;
  color: string;
  icon: string;
  /** Net spend (expenses minus refunds) in the conversion context's base currency. */
  spentMinor: number;
  count: number;
  share: number;
  unconvertedCount: number;
}

interface CategoryAccumulator {
  spentMinor: number;
  count: number;
  unconvertedCount: number;
}

function categoryMeta(categoryId: string | null, categories: Map<string, Category>) {
  const category = categoryId ? categories.get(categoryId) : undefined;
  return {
    name: category?.name ?? "Uncategorized",
    color: category?.color ?? "#5C6B7A",
    icon: category?.icon ?? "circle-ellipsis",
  };
}

/**
 * Spending by category for expenses and refunds in a range. Refunds reduce the
 * category they were filed under; categories with a zero net are omitted.
 */
export function categoryBreakdown(
  transactions: Transaction[],
  range: DateRange,
  context: ConversionContext,
  categories: Category[],
): CategorySpend[] {
  const lookup = new Map(categories.map((category) => [category.id, category]));
  const totals = new Map<string | null, CategoryAccumulator>();

  for (const tx of transactions) {
    if (tx.type !== "expense" && tx.type !== "refund") continue;
    if (!isInRange(tx.date, range)) continue;
    const key = tx.categoryId && lookup.has(tx.categoryId) ? tx.categoryId : null;
    const bucket = totals.get(key) ?? { spentMinor: 0, count: 0, unconvertedCount: 0 };
    bucket.count += 1;
    const converted = context.toBase(tx.amountMinor, tx.currency);
    if (converted === null) {
      bucket.unconvertedCount += 1;
    } else if (tx.type === "expense") {
      bucket.spentMinor += converted;
    } else {
      bucket.spentMinor -= converted;
    }
    totals.set(key, bucket);
  }

  const rows = [...totals.entries()]
    .filter(([, value]) => value.spentMinor !== 0 || value.unconvertedCount > 0)
    .map(([categoryId, value]) => {
      const meta = categoryMeta(categoryId, lookup);
      return {
        categoryId,
        name: meta.name,
        color: meta.color,
        icon: meta.icon,
        spentMinor: value.spentMinor,
        count: value.count,
        share: 0,
        unconvertedCount: value.unconvertedCount,
      };
    })
    .sort((a, b) => b.spentMinor - a.spentMinor);

  const positiveTotal = rows.reduce((sum, row) => (row.spentMinor > 0 ? sum + row.spentMinor : sum), 0);
  for (const row of rows) {
    row.share = positiveTotal > 0 && row.spentMinor > 0 ? (row.spentMinor / positiveTotal) * 100 : 0;
  }
  return rows;
}

export interface MerchantSpend {
  merchant: string;
  spentMinor: number;
  count: number;
  share: number;
  lastDate: string;
  categoryId: string | null;
}

/** Merchants ranked by net spending (expenses minus refunds). */
export function merchantBreakdown(
  transactions: Transaction[],
  range: DateRange,
  context: ConversionContext,
  limit = 8,
): MerchantSpend[] {
  const totals = new Map<string, { display: string; spentMinor: number; count: number; lastDate: string }>();
  for (const tx of transactions) {
    if (tx.type !== "expense" && tx.type !== "refund") continue;
    if (!isInRange(tx.date, range)) continue;
    const converted = context.toBase(tx.amountMinor, tx.currency);
    if (converted === null) continue;
    const merchant = (tx.merchant.trim() || tx.description.trim() || "Unknown").trim();
    const key = merchant.toLowerCase();
    const bucket = totals.get(key) ?? { display: merchant, spentMinor: 0, count: 0, lastDate: tx.date };
    bucket.count += 1;
    bucket.spentMinor += tx.type === "expense" ? converted : -converted;
    if (tx.date > bucket.lastDate) bucket.lastDate = tx.date;
    totals.set(key, bucket);
  }
  const rows = [...totals.entries()]
    .map(([key, value]) => ({ key, ...value }))
    .filter((row) => row.spentMinor > 0)
    .sort((a, b) => b.spentMinor - a.spentMinor);
  const total = rows.reduce((sum, row) => sum + row.spentMinor, 0);
  return rows.slice(0, limit).map((row) => ({
    merchant: row.display,
    spentMinor: row.spentMinor,
    count: row.count,
    share: total > 0 ? (row.spentMinor / total) * 100 : 0,
    lastDate: row.lastDate,
    categoryId: null,
  }));
}

export type SeriesGranularity = "daily" | "weekly" | "monthly";

export interface SeriesBucket {
  key: string;
  label: string;
  fullLabel: string;
  start: string;
  end: string;
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
}

interface BucketDraft extends SeriesBucket {
  gross: number;
  refunds: number;
}

/**
 * Groups income and net expenses into calendar buckets covering the range.
 * Buckets with no activity are still returned with zero values so charts keep
 * an honest time axis.
 */
export function buildSeries(
  transactions: Transaction[],
  range: DateRange,
  context: ConversionContext,
  granularity: SeriesGranularity,
  weekStartsOn: 0 | 1 | 6 = 1,
): SeriesBucket[] {
  const start = parseISO(range.start);
  const end = parseISO(range.end);
  const buckets: BucketDraft[] = [];

  if (granularity === "daily") {
    const days = Math.min(eachDayOfInterval({ start, end }).length, 400);
    for (let index = 0; index < days; index += 1) {
      const day = addDays(start, index);
      const iso = toIsoDate(day);
      buckets.push({
        key: iso,
        label: format(day, "d MMM"),
        fullLabel: format(day, "EEE, d MMM yyyy"),
        start: iso,
        end: iso,
        incomeMinor: 0,
        expenseMinor: 0,
        netMinor: 0,
        gross: 0,
        refunds: 0,
      });
    }
  } else if (granularity === "weekly") {
    let cursor = startOfWeek(start, { weekStartsOn });
    let safety = 0;
    while (!isAfter(cursor, end) && safety < 400) {
      const weekEnd = endOfWeek(cursor, { weekStartsOn });
      buckets.push({
        key: toIsoDate(cursor),
        label: format(cursor, "d MMM"),
        fullLabel: `${format(cursor, "d MMM")} – ${format(weekEnd, "d MMM")}`,
        start: toIsoDate(cursor),
        end: toIsoDate(weekEnd),
        incomeMinor: 0,
        expenseMinor: 0,
        netMinor: 0,
        gross: 0,
        refunds: 0,
      });
      cursor = addDays(cursor, 7);
      safety += 1;
    }
  } else {
    let cursor = startOfMonth(start);
    let safety = 0;
    while (!isAfter(cursor, end) && safety < 240) {
      const monthEnd = endOfMonth(cursor);
      buckets.push({
        key: toIsoDate(cursor),
        label: format(cursor, "MMM yy"),
        fullLabel: format(cursor, "MMMM yyyy"),
        start: toIsoDate(cursor),
        end: toIsoDate(monthEnd),
        incomeMinor: 0,
        expenseMinor: 0,
        netMinor: 0,
        gross: 0,
        refunds: 0,
      });
      cursor = addMonths(cursor, 1);
      safety += 1;
    }
  }

  if (buckets.length === 0) return [];

  const bucketIndexFor = (date: string): number => {
    if (granularity === "daily") {
      return differenceInCalendarDays(parseISO(date), start);
    }
    if (granularity === "weekly") {
      const firstWeekStart = parseISO(buckets[0].key);
      return Math.floor(differenceInCalendarDays(parseISO(date), firstWeekStart) / 7);
    }
    const target = parseISO(date);
    const first = parseISO(buckets[0].key);
    return (target.getFullYear() - first.getFullYear()) * 12 + (target.getMonth() - first.getMonth());
  };

  for (const tx of transactions) {
    if (tx.type === "transfer") continue;
    if (!isInRange(tx.date, range)) continue;
    const index = bucketIndexFor(tx.date);
    const bucket = buckets[index];
    if (!bucket) continue;
    const converted = context.toBase(tx.amountMinor, tx.currency);
    if (converted === null) continue;
    if (tx.type === "income") bucket.incomeMinor += converted;
    else if (tx.type === "expense") bucket.gross += converted;
    else if (tx.type === "refund") bucket.refunds += converted;
  }

  return buckets.map(({ gross, refunds, ...bucket }) => {
    const expenseMinor = gross - refunds;
    return { ...bucket, expenseMinor, netMinor: bucket.incomeMinor - expenseMinor };
  });
}

/** Weekday with the highest net spending in a range (0 = Sunday). */
export function topSpendingWeekday(
  transactions: Transaction[],
  range: DateRange,
  context: ConversionContext,
): { weekday: number; spentMinor: number } | null {
  const totals = new Array<number>(7).fill(0);
  for (const tx of transactions) {
    if (tx.type !== "expense" && tx.type !== "refund") continue;
    if (!isInRange(tx.date, range)) continue;
    const converted = context.toBase(tx.amountMinor, tx.currency);
    if (converted === null) continue;
    const weekday = parseISO(tx.date).getDay();
    totals[weekday] += tx.type === "expense" ? converted : -converted;
  }
  let best = -1;
  let bestValue = 0;
  totals.forEach((value, index) => {
    if (value > bestValue) {
      bestValue = value;
      best = index;
    }
  });
  return best >= 0 ? { weekday: best, spentMinor: bestValue } : null;
}

export const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
