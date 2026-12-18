import { addDays, endOfMonth, parseISO, startOfMonth } from "date-fns";
import type { AppData } from "@/lib/db/app-data";
import type { ResolvedPeriod, DateRange } from "@/lib/dates/periods";
import {
  createConversionContext,
  type ConversionContext,
} from "@/lib/calculations/currency";
import { calculateBudgetProgress, type BudgetProgress } from "@/lib/calculations/budgets";
import { calculateGoalProgress } from "@/lib/calculations/goals";
import { occurrencesInRange, getUpcomingPayments, type UpcomingPayment } from "@/lib/calculations/recurring";
import {
  categoryBreakdown,
  isInRange,
  summarizeCashFlow,
  topSpendingWeekday,
  WEEKDAY_NAMES,
} from "@/lib/calculations/transactions";
import { formatMinor } from "@/lib/formatting/money";
import { formatShortDate, toIsoDate } from "@/lib/formatting/date";
import type { Transaction } from "@/types/domain";

export type InsightSeverity = "positive" | "neutral" | "warning" | "critical";

export interface Insight {
  id: string;
  title: string;
  description: string;
  /** Plain-language explanation of the calculation behind the insight. */
  reason: string;
  severity: InsightSeverity;
  href?: string;
  hrefLabel?: string;
  amountMinor?: number;
  periodLabel?: string;
}

const SEVERITY_ORDER: Record<InsightSeverity, number> = { critical: 0, warning: 1, positive: 2, neutral: 3 };

/**
 * Deterministic, explainable observations from the user's own ledger.
 * Every insight carries the arithmetic that produced it; when the period has
 * no usable activity the engine returns an empty list instead of inventing
 * something to say.
 */
export function buildInsights(data: AppData, range: ResolvedPeriod, now: Date = new Date()): Insight[] {
  const context: ConversionContext = createConversionContext(data.exchangeRates, data.preferences.baseCurrency);
  const money = (minor: number) =>
    formatMinor(minor, data.preferences.baseCurrency, {
      locale: data.preferences.locale,
      numberFormat: data.preferences.numberFormat,
    });
  const insights: Insight[] = [];

  const current = summarizeCashFlow(data.transactions, range, context);
  const previous = summarizeCashFlow(data.transactions, range.previous, context);
  const hasActivity = current.incomeMinor > 0 || current.expensesMinor !== 0 || current.transactionCount > 0;

  // 1. Negative cash flow or healthy savings rate
  if (current.incomeMinor > 0 && current.netMinor < 0) {
    insights.push({
      id: "cashflow-negative",
      title: `Cash flow is negative for ${range.label.toLowerCase()}`,
      description: `Spending is ${money(Math.abs(current.netMinor))} more than income in this period.`,
      reason: `Net cash flow = income (${money(current.incomeMinor)}) − net expenses (${money(current.expensesMinor)}) = ${money(current.netMinor)}. Transfers between your own accounts are excluded.`,
      severity: "warning",
      href: "/app/transactions?type=expense",
      hrefLabel: "Review expenses",
      periodLabel: range.label,
    });
  } else if (current.incomeMinor > 0 && current.savingsRate !== null && current.savingsRate >= 10) {
    insights.push({
      id: "savings-rate",
      title: `You kept ${Math.round(current.savingsRate)}% of income as net cash flow`,
      description: `Income of ${money(current.incomeMinor)} against net expenses of ${money(current.expensesMinor)} left ${money(current.netMinor)} available in ${range.label.toLowerCase()}.`,
      reason: `Savings rate = net cash flow ÷ income × 100 = ${Math.round(current.netMinor)} ÷ ${Math.round(current.incomeMinor)} × 100. Refunds reduce expenses; transfers are excluded.`,
      severity: "positive",
      href: "/app/reports",
      hrefLabel: "Open reports",
      periodLabel: range.label,
    });
  }

  // 2. Category changes vs previous equivalent period
  const currentCategories = categoryBreakdown(data.transactions, range, context, data.categories);
  const previousCategories = categoryBreakdown(data.transactions, range.previous, context, data.categories);
  if (range.hasComparablePrevious) {
    const previousById = new Map(previousCategories.map((row) => [row.categoryId, row]));
    const changes = currentCategories
      .filter((row) => row.categoryId && row.spentMinor > 0)
      .map((row) => {
        const before = row.categoryId ? previousById.get(row.categoryId) : undefined;
        if (!before || before.spentMinor <= 0) return null;
        const change = ((row.spentMinor - before.spentMinor) / before.spentMinor) * 100;
        return { row, before, change, delta: row.spentMinor - before.spentMinor };
      })
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry && Math.abs(entry.change) >= 10 && Math.abs(entry.delta) >= 50_000))
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
      .slice(0, 2);

    for (const { row, before, change } of changes) {
      const up = change > 0;
      insights.push({
        id: `category-change-${row.categoryId}`,
        title: `${row.name} spending is ${up ? "up" : "down"} ${Math.abs(change).toFixed(0)}%`,
        description: `${row.name} is ${money(row.spentMinor)} in ${range.label.toLowerCase()} compared with ${money(before.spentMinor)} in the previous period.`,
        reason: `Category change = (${money(row.spentMinor)} − ${money(before.spentMinor)}) ÷ ${money(before.spentMinor)} × 100 = ${change >= 0 ? "+" : ""}${change.toFixed(1)}%. Previous window: ${range.previous.start} to ${range.previous.end}. Refunds filed under this category reduce its total.`,
        severity: up ? "warning" : "positive",
        href: row.categoryId ? `/app/transactions?category=${row.categoryId}` : "/app/transactions",
        hrefLabel: `View ${row.name} transactions`,
        amountMinor: row.spentMinor,
        periodLabel: range.label,
      });
    }
  }

  // 3. Budget alerts
  const budgetRows: BudgetProgress[] = data.budgets.map((budget) =>
    calculateBudgetProgress(budget, data.transactions, now, context.convert),
  );
  const budgetAlerts = budgetRows
    .filter((row) => row.window && (row.status === "warning" || row.status === "exceeded"))
    .sort((a, b) => (b.percentUsed ?? 0) - (a.percentUsed ?? 0))
    .slice(0, 2);
  for (const progress of budgetAlerts) {
    const percent = progress.percentUsed ?? 0;
    const limit = formatMinor(progress.budget.amountMinor, progress.budget.currency, {
      locale: data.preferences.locale,
      numberFormat: data.preferences.numberFormat,
    });
    insights.push({
      id: `budget-${progress.budget.id}-${progress.window?.key ?? "x"}`,
      title:
        progress.status === "exceeded"
          ? `${progress.budget.name} is over its budget`
          : `${progress.budget.name} has used ${Math.round(percent)}% of its budget`,
      description:
        progress.status === "exceeded"
          ? `${money(progress.spentMinor)} spent against a ${limit} limit for ${progress.window?.label}. That is ${money(Math.abs(progress.remainingMinor))} over.`
          : `${money(progress.spentMinor)} spent of ${limit} for ${progress.window?.label}, above the ${progress.budget.warningThreshold}% warning threshold.`,
      reason: `Budget usage = eligible expenses minus refunds ÷ limit × 100 = ${percent.toFixed(1)}%. Only spending in the budget's category and date window counts; income and transfers are ignored.`,
      severity: progress.status === "exceeded" ? "critical" : "warning",
      href: "/app/budgets",
      hrefLabel: "Review budgets",
      amountMinor: progress.spentMinor,
      periodLabel: progress.window?.label,
    });
  }

  // 4. Upcoming recurring payments
  const upcoming: UpcomingPayment[] = getUpcomingPayments(data.recurringPayments, toIsoDate(now), 7);
  if (upcoming.length > 0) {
    const overdue = upcoming.filter((row) => row.status === "overdue");
    const nextSeven = upcoming.filter((row) => row.status !== "overdue");
    if (nextSeven.length > 0) {
      const total = nextSeven.reduce((sum, row) => sum + (context.toBase(row.rule.amountMinor, row.rule.currency) ?? 0), 0);
      insights.push({
        id: "recurring-week",
        title: `${nextSeven.length} recurring ${nextSeven.length === 1 ? "payment is" : "payments are"} scheduled in the next 7 days`,
        description: `${nextSeven.map((row) => row.rule.name).slice(0, 3).join(", ")}${nextSeven.length > 3 ? " and others" : ""} — about ${money(total)} in total if every one is an expense.`,
        reason: `Counted from active schedules whose next due date falls between ${formatShortDate(toIsoDate(now))} and ${formatShortDate(toIsoDate(addDays(now, 7)))}. Income schedules are included in the count but not in the expense estimate.`,
        severity: "neutral",
        href: "/app/recurring",
        hrefLabel: "Open recurring payments",
        periodLabel: "Next 7 days",
      });
    }
    if (overdue.length > 0) {
      insights.push({
        id: "recurring-overdue",
        title: `${overdue.length} recurring ${overdue.length === 1 ? "payment is" : "payments are"} overdue`,
        description: `${overdue.map((row) => row.rule.name).slice(0, 3).join(", ")} still need to be recorded or rescheduled.`,
        reason: "Overdue means the stored next due date is before today and the schedule is still active. PocketLedger never records payments automatically.",
        severity: "warning",
        href: "/app/recurring",
        hrefLabel: "Review overdue payments",
      });
    }
  }

  // 5. Largest category and highest spending weekday
  const topCategory = currentCategories.find((row) => row.spentMinor > 0);
  if (topCategory && current.expensesMinor > 0) {
    insights.push({
      id: `largest-category-${topCategory.categoryId ?? "none"}`,
      title: `${topCategory.name} is your largest spending category`,
      description: `${money(topCategory.spentMinor)} across ${topCategory.count} ${topCategory.count === 1 ? "transaction" : "transactions"} — ${topCategory.share.toFixed(0)}% of categorised spending in ${range.label.toLowerCase()}.`,
      reason: `Category share = category net spend (expenses − refunds) ÷ total positive category net spend × 100. Uncategorised spending is included under its own row.`,
      severity: "neutral",
      href: topCategory.categoryId ? `/app/transactions?category=${topCategory.categoryId}` : "/app/transactions?category=none",
      hrefLabel: "View these transactions",
      amountMinor: topCategory.spentMinor,
      periodLabel: range.label,
    });
  }
  const weekday = topSpendingWeekday(data.transactions, range, context);
  if (weekday && weekday.spentMinor > 0) {
    insights.push({
      id: "top-weekday",
      title: `${WEEKDAY_NAMES[weekday.weekday]} is your highest spending day`,
      description: `${money(weekday.spentMinor)} of net spending landed on ${WEEKDAY_NAMES[weekday.weekday]}s during ${range.label.toLowerCase()}.`,
      reason: `Net expenses (expenses minus refunds) were grouped by the weekday of each transaction date between ${range.start} and ${range.end}; ${WEEKDAY_NAMES[weekday.weekday]} had the largest total.`,
      severity: "neutral",
      href: "/app/reports",
      hrefLabel: "See spending patterns",
      periodLabel: range.label,
    });
  }

  // 6. Savings contributions trend
  const contributionIn = (window: DateRange) =>
    data.savingsContributions
      .filter((entry) => isInRange(entry.date, window))
      .reduce((sum, entry) => sum + (context.toBase(entry.amountMinor, entry.currency) ?? 0), 0);
  const contributedNow = contributionIn(range);
  const contributedBefore = contributionIn(range.previous);
  if (range.hasComparablePrevious && contributedNow > 0 && contributedBefore > 0 && contributedNow !== contributedBefore) {
    const change = ((contributedNow - contributedBefore) / contributedBefore) * 100;
    if (Math.abs(change) >= 5) {
      const up = change > 0;
      insights.push({
        id: "savings-trend",
        title: `Savings contributions ${up ? "increased" : "decreased"} ${Math.abs(change).toFixed(0)}%`,
        description: `You contributed ${money(contributedNow)} toward goals in ${range.label.toLowerCase()}, compared with ${money(contributedBefore)} in the previous period.`,
        reason: `Contribution change = (${money(contributedNow)} − ${money(contributedBefore)}) ÷ ${money(contributedBefore)} × 100. Contributions are ledger entries on savings goals, separate from day-to-day account transactions.`,
        severity: up ? "positive" : "neutral",
        href: "/app/goals",
        hrefLabel: "Open savings goals",
        periodLabel: range.label,
      });
    }
  }

  // 7. Goal progress highlights (only when a goal is genuinely close)
  for (const goal of data.savingsGoals) {
    if (goal.status !== "active") continue;
    const progress = calculateGoalProgress(goal, data.savingsContributions, now);
    if (progress.isComplete) continue;
    if (progress.progressPercent >= 80) {
      insights.push({
        id: `goal-close-${goal.id}`,
        title: `${goal.name} is ${Math.round(progress.progressPercent)}% funded`,
        description: `${money(progress.remainingMinor)} left to reach the ${money(progress.targetMinor)} target.`,
        reason: `Goal progress = total contributions (${money(progress.savedMinor)}) ÷ target (${money(progress.targetMinor)}) × 100.`,
        severity: "positive",
        href: "/app/goals",
        hrefLabel: "Contribute to this goal",
        amountMinor: progress.savedMinor,
      });
    }
  }

  if (!hasActivity && insights.length === 0) return [];

  return insights.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]).slice(0, 8);
}

export interface ForecastMonth {
  monthStart: string;
  monthEnd: string;
  today: string;
  daysInMonth: number;
  remainingDays: number;
  actualIncomeMinor: number;
  actualExpensesMinor: number;
  scheduledIncomeMinor: number;
  scheduledExpensesMinor: number;
  variableAverageDailyMinor: number;
  projectedVariableMinor: number;
  projectedIncomeMinor: number;
  projectedExpensesMinor: number;
  projectedNetMinor: number;
  hasEnoughHistory: boolean;
  assumptions: string[];
}

/**
 * Month-end cash-flow projection. Actuals cover the 1st through today.
 * Remaining scheduled occurrences come from active recurring rules, and
 * variable spending is projected from the average daily non-recurring
 * spending of the last 90 days. This is a simple estimate, not a promise.
 */
export function buildMonthForecast(data: AppData, now: Date = new Date()): ForecastMonth {
  const context = createConversionContext(data.exchangeRates, data.preferences.baseCurrency);
  const monthStart = toIsoDate(startOfMonth(now));
  const monthEnd = toIsoDate(endOfMonth(now));
  const today = toIsoDate(now);
  const daysInMonth = Number(monthEnd.slice(8, 10));
  const remainingDays = Math.max(0, daysInMonth - now.getDate());

  let actualIncomeMinor = 0;
  let actualExpensesMinor = 0;
  for (const tx of data.transactions) {
    if (tx.type === "transfer") continue;
    if (tx.date < monthStart || tx.date > today) continue;
    const converted = context.toBase(tx.amountMinor, tx.currency);
    if (converted === null) continue;
    if (tx.type === "income") actualIncomeMinor += converted;
    else if (tx.type === "expense") actualExpensesMinor += converted;
    else actualExpensesMinor -= converted;
  }

  let scheduledIncomeMinor = 0;
  let scheduledExpensesMinor = 0;
  for (const rule of data.recurringPayments) {
    if (rule.status !== "active") continue;
    const dates = occurrencesInRange(rule, { start: toIsoDate(addDays(now, 1)), end: monthEnd });
    const converted = context.toBase(rule.amountMinor, rule.currency);
    if (converted === null) continue;
    for (const _date of dates) {
      if (rule.type === "income") scheduledIncomeMinor += converted;
      else scheduledExpensesMinor += converted;
    }
  }

  // Variable baseline: non-recurring spending over the previous 90 days.
  const windowStart = toIsoDate(addDays(now, -90));
  let variableTotal = 0;
  let trackedDays = 0;
  const windowTx = data.transactions.filter((tx) => tx.date >= windowStart && tx.date <= today);
  if (windowTx.length > 0) {
    const earliest = windowTx.reduce((min, tx) => (tx.date < min ? tx.date : min), today);
    trackedDays = Math.max(1, Math.round((parseISO(today).getTime() - parseISO(earliest).getTime()) / 86_400_000) + 1);
    for (const tx of windowTx) {
      if (tx.type !== "expense" && tx.type !== "refund") continue;
      if (tx.recurringRuleId) continue; // scheduled bills are projected separately
      const converted = context.toBase(tx.amountMinor, tx.currency);
      if (converted === null) continue;
      variableTotal += tx.type === "expense" ? converted : -converted;
    }
  }
  const hasEnoughHistory = trackedDays >= 14;
  const variableAverageDailyMinor = trackedDays > 0 ? Math.max(0, Math.round(variableTotal / trackedDays)) : 0;
  const projectedVariableMinor = hasEnoughHistory ? variableAverageDailyMinor * remainingDays : 0;

  const projectedIncomeMinor = actualIncomeMinor + scheduledIncomeMinor;
  const projectedExpensesMinor = actualExpensesMinor + scheduledExpensesMinor + projectedVariableMinor;

  return {
    monthStart,
    monthEnd,
    today,
    daysInMonth,
    remainingDays,
    actualIncomeMinor,
    actualExpensesMinor,
    scheduledIncomeMinor,
    scheduledExpensesMinor,
    variableAverageDailyMinor,
    projectedVariableMinor,
    projectedIncomeMinor,
    projectedExpensesMinor,
    projectedNetMinor: projectedIncomeMinor - projectedExpensesMinor,
    hasEnoughHistory,
    assumptions: [
      `Actuals cover ${formatShortDate(monthStart)} to ${formatShortDate(today)} (${moneyText(actualIncomeMinor, data)} income, ${moneyText(actualExpensesMinor, data)} net expenses).`,
      `Scheduled income and bills come from active recurring schedules due between ${formatShortDate(toIsoDate(addDays(now, 1)))} and ${formatShortDate(monthEnd)}.`,
      hasEnoughHistory
        ? `Variable spending is projected at ${moneyText(variableAverageDailyMinor, data)} per day (average non-recurring spending over the tracked window) for the remaining ${remainingDays} ${remainingDays === 1 ? "day" : "days"}.`
        : "Variable spending is not projected yet because there are fewer than 14 days of history in the last 90 days.",
      "Transfers between your own accounts are excluded. Actual spending may differ; this projection is an estimate, not advice.",
    ],
  };
}

function moneyText(minor: number, data: AppData): string {
  return formatMinor(minor, data.preferences.baseCurrency, {
    locale: data.preferences.locale,
    numberFormat: data.preferences.numberFormat,
  });
}

export interface SpendingAnomaly {
  transaction: Transaction;
  categoryName: string;
  medianMinor: number;
  madMinor: number;
  ratio: number;
  reason: string;
}

/**
 * Robust outlier detection: an expense from the last 30 days is flagged when
 * its category has at least six earlier expenses in the last 180 days and the
 * amount is both more than 2.5× the median and above median + 3 robust
 * standard deviations (MAD × 1.4826).
 */
export function detectSpendingAnomalies(data: AppData, now: Date = new Date()): SpendingAnomaly[] {
  const context = createConversionContext(data.exchangeRates, data.preferences.baseCurrency);
  const today = toIsoDate(now);
  const lookbackStart = toIsoDate(addDays(now, -180));
  const recentStart = toIsoDate(addDays(now, -30));
  const categoryById = new Map(data.categories.map((category) => [category.id, category]));

  const byCategory = new Map<string, { date: string; minor: number; tx?: Transaction }[]>();
  for (const tx of data.transactions) {
    if (tx.type !== "expense") continue;
    if (tx.date < lookbackStart || tx.date > today) continue;
    if (!tx.categoryId) continue;
    const converted = context.toBase(tx.amountMinor, tx.currency);
    if (converted === null) continue;
    const list = byCategory.get(tx.categoryId) ?? [];
    list.push({ date: tx.date, minor: converted, tx: tx.date >= recentStart ? tx : undefined });
    byCategory.set(tx.categoryId, list);
  }

  const anomalies: SpendingAnomaly[] = [];
  for (const [categoryId, entries] of byCategory) {
    const baseline = entries.filter((entry) => entry.date < recentStart).map((entry) => entry.minor);
    if (baseline.length < 6) continue;
    const sorted = [...baseline].sort((a, b) => a - b);
    const median = medianOf(sorted);
    const deviations = sorted.map((value) => Math.abs(value - median)).sort((a, b) => a - b);
    const mad = medianOf(deviations);
    const threshold = Math.max(median * 2.5, median + 3 * 1.4826 * mad);
    for (const entry of entries) {
      if (!entry.tx) continue;
      if (mad === 0 && entry.minor <= median * 2.5) continue;
      if (entry.minor <= threshold) continue;
      anomalies.push({
        transaction: entry.tx,
        categoryName: categoryById.get(categoryId)?.name ?? "Uncategorized",
        medianMinor: median,
        madMinor: mad,
        ratio: median > 0 ? entry.minor / median : 0,
        reason: `Amount is ${(median > 0 ? entry.minor / median : 0).toFixed(1)}× the ${categoryById.get(categoryId)?.name ?? "category"} median of ${moneyText(median, data)} across ${baseline.length} earlier expenses. Flagged because it is above 2.5× the median and more than 3 robust deviations (median + 3 × 1.4826 × MAD = ${moneyText(Math.round(median + 3 * 1.4826 * mad), data)}).`,
      });
    }
  }
  return anomalies.sort((a, b) => b.ratio - a.ratio).slice(0, 5);
}

function medianOf(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
}
