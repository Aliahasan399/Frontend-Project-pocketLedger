import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  format,
  parseISO,
  startOfMonth,
} from "date-fns";
import type { Budget, CurrencyCode, Transaction } from "@/types/domain";
import type { DateRange } from "@/lib/dates/periods";
import { precedingRange } from "@/lib/dates/periods";
import type { Converter } from "@/lib/calculations/currency";
import { toIsoDate } from "@/lib/formatting/date";
import { isInRange } from "@/lib/calculations/transactions";

export interface BudgetWindow extends DateRange {
  key: string;
  label: string;
}

export type BudgetStatus = "inactive" | "on-track" | "warning" | "exceeded";

export interface BudgetProgress {
  budget: Budget;
  window: BudgetWindow | null;
  spentMinor: number;
  remainingMinor: number;
  /** spent ÷ limit × 100. Null when the limit is zero. */
  percentUsed: number | null;
  status: BudgetStatus;
  hasSpending: boolean;
  transactionCount: number;
  unconvertedCount: number;
}

/**
 * Current period window for a budget containing `reference`.
 * - monthly: the calendar month of the reference date (active from startDate's month).
 * - weekly: 7-day windows anchored on startDate.
 * - custom: the fixed startDate–endDate range.
 * Returns null when the reference date falls outside the budget's lifetime.
 */
export function getBudgetWindow(budget: Budget, reference: Date): BudgetWindow | null {
  const referenceIso = toIsoDate(reference);

  if (budget.period === "monthly") {
    if (budget.endDate && referenceIso > budget.endDate) return null;
    const windowStart = startOfMonth(reference);
    const windowEnd = endOfMonth(reference);
    // A monthly budget is active from the month it starts, even if startDate is mid-month.
    if (toIsoDate(windowEnd) < budget.startDate) return null;
    return {
      key: `M:${format(windowStart, "yyyy-MM")}`,
      start: toIsoDate(windowStart),
      end: toIsoDate(windowEnd),
      label: format(windowStart, "MMMM yyyy"),
    };
  }

  if (budget.period === "weekly") {
    const anchor = parseISO(budget.startDate);
    const days = differenceInCalendarDays(reference, anchor);
    if (days < 0) return null;
    const offset = Math.floor(days / 7) * 7;
    const windowStart = addDays(anchor, offset);
    const windowEnd = addDays(windowStart, 6);
    if (budget.endDate && toIsoDate(windowStart) > budget.endDate) return null;
    return {
      key: `W:${toIsoDate(windowStart)}`,
      start: toIsoDate(windowStart),
      end: toIsoDate(windowEnd),
      label: `${format(windowStart, "d MMM")} – ${format(windowEnd, "d MMM")}`,
    };
  }

  const start = budget.startDate;
  const end = budget.endDate ?? budget.startDate;
  if (referenceIso < start || referenceIso > end) return null;
  return {
    key: `C:${start}:${end}`,
    start,
    end,
    label: `${format(parseISO(start), "d MMM")} – ${format(parseISO(end), "d MMM yyyy")}`,
  };
}

/** The window immediately before `window` for period-over-period comparisons. */
export function getPreviousBudgetWindow(budget: Budget, window: BudgetWindow): BudgetWindow {
  if (budget.period === "monthly") {
    const previousStart = startOfMonth(addMonths(parseISO(window.start), -1));
    const previousEnd = endOfMonth(previousStart);
    return {
      key: `M:${format(previousStart, "yyyy-MM")}`,
      start: toIsoDate(previousStart),
      end: toIsoDate(previousEnd),
      label: format(previousStart, "MMMM yyyy"),
    };
  }
  if (budget.period === "weekly") {
    const previousStart = addDays(parseISO(window.start), -7);
    return {
      key: `W:${toIsoDate(previousStart)}`,
      start: toIsoDate(previousStart),
      end: toIsoDate(addDays(previousStart, 6)),
      label: "Previous week",
    };
  }
  const range = precedingRange({ start: window.start, end: window.end });
  return { key: `C:prev:${range.start}`, ...range, label: "Previous period" };
}

/** Net eligible spending for a budget inside an explicit window. */
export function calculateBudgetSpending(
  budget: Budget,
  transactions: Transaction[],
  window: DateRange,
  convert?: Converter,
): { spentMinor: number; transactionCount: number; unconvertedCount: number } {
  let spentMinor = 0;
  let transactionCount = 0;
  let unconvertedCount = 0;
  for (const tx of transactions) {
    if (tx.type !== "expense" && tx.type !== "refund") continue;
    if (!isInRange(tx.date, window)) continue;
    if (budget.categoryId && tx.categoryId !== budget.categoryId) continue;
    const converted: number | null =
      tx.currency === budget.currency
        ? tx.amountMinor
        : convert
          ? convert(tx.amountMinor, tx.currency, budget.currency as CurrencyCode)
          : null;
    if (converted === null) {
      unconvertedCount += 1;
      continue;
    }
    transactionCount += 1;
    spentMinor += tx.type === "expense" ? converted : -converted;
  }
  return { spentMinor, transactionCount, unconvertedCount };
}

/**
 * Budget math: eligible spending is expenses in the window whose category
 * matches (all categories for overall budgets), converted to the budget
 * currency, minus refunds. Income and transfers never count.
 */
export function calculateBudgetProgress(
  budget: Budget,
  transactions: Transaction[],
  reference: Date = new Date(),
  convert?: Converter,
): BudgetProgress {
  const window = getBudgetWindow(budget, reference);
  if (!window) {
    return {
      budget,
      window: null,
      spentMinor: 0,
      remainingMinor: budget.amountMinor,
      percentUsed: budget.amountMinor > 0 ? 0 : null,
      status: "inactive",
      hasSpending: false,
      transactionCount: 0,
      unconvertedCount: 0,
    };
  }

  const { spentMinor, transactionCount, unconvertedCount } = calculateBudgetSpending(
    budget,
    transactions,
    window,
    convert,
  );
  const remainingMinor = budget.amountMinor - spentMinor;
  const percentUsed = budget.amountMinor > 0 ? (spentMinor / budget.amountMinor) * 100 : null;
  let status: BudgetStatus = "on-track";
  if (spentMinor > budget.amountMinor) status = "exceeded";
  else if (percentUsed !== null && percentUsed >= budget.warningThreshold) status = "warning";

  return {
    budget,
    window,
    spentMinor,
    remainingMinor,
    percentUsed,
    status,
    hasSpending: spentMinor > 0,
    transactionCount,
    unconvertedCount,
  };
}

export interface BudgetRecommendation {
  budgetId: string;
  title: string;
  detail: string;
}

/**
 * Transparent suggestions built only from real history: a category needs
 * spending in both the current and previous window before a trend is stated.
 */
export function buildBudgetRecommendations(
  budgets: Budget[],
  transactions: Transaction[],
  reference: Date = new Date(),
  convert?: Converter,
): BudgetRecommendation[] {
  const recommendations: BudgetRecommendation[] = [];
  for (const budget of budgets) {
    const window = getBudgetWindow(budget, reference);
    if (!window) continue;
    const current = calculateBudgetProgress(budget, transactions, reference, convert);
    const previousWindow = getPreviousBudgetWindow(budget, window);
    const previous = calculateBudgetSpending(budget, transactions, previousWindow, convert);

    if (current.status === "exceeded") {
      recommendations.push({
        budgetId: budget.id,
        title: `${budget.name} is over its limit`,
        detail: `${window.label} spending has passed the configured limit. Review the transactions in this budget or raise the limit if it no longer fits your plan.`,
      });
      continue;
    }
    if (previous.spentMinor > 0 && current.spentMinor > previous.spentMinor) {
      const change = ((current.spentMinor - previous.spentMinor) / previous.spentMinor) * 100;
      if (change >= 15) {
        recommendations.push({
          budgetId: budget.id,
          title: `${budget.name} spending is up ${change.toFixed(0)}%`,
          detail: `You have spent more in ${window.label} than in the previous period. Consider slowing down here or adjusting the budget if this level is the new normal.`,
        });
      }
    }
  }
  return recommendations;
}
