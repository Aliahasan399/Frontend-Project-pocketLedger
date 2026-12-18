"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CircleAlert,
  CircleCheck,
  Clock,
  CreditCard,
  Landmark,
  Lightbulb,
  Minus,
  PiggyBank,
  Plus,
  ReceiptText,
  Repeat,
  Target,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Upload,
  Wallet,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAppData } from "@/hooks/use-app-data";
import { useFormatters } from "@/hooks/use-format";
import { useUIStore } from "@/stores/ui-store";
import { resolvePeriod } from "@/lib/dates/periods";
import { createConversionContext } from "@/lib/calculations/currency";
import { calculateTotalBalance, withAccountBalances } from "@/lib/calculations/accounts";
import {
  buildSeries,
  categoryBreakdown,
  percentChange,
  summarizeCashFlow,
  type SeriesGranularity,
} from "@/lib/calculations/transactions";
import { calculateBudgetProgress, type BudgetProgress } from "@/lib/calculations/budgets";
import { getUpcomingPayments } from "@/lib/calculations/recurring";
import { calculateGoalProgress, type GoalProgress } from "@/lib/calculations/goals";
import { buildInsights, type Insight } from "@/lib/insights/engine";
import { recordRecurringPayment } from "@/lib/repositories/recurring";
import { errorMessage } from "@/lib/errors";
import { formatLongDate, toIsoDate } from "@/lib/formatting/date";
import { daysBetween } from "@/lib/formatting/date";
import { cn } from "@/lib/utils";
import type { AppData } from "@/lib/db/app-data";
import type { CurrencyCode } from "@/types/domain";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CategoryLabel, EmptyState, Money, ProgressBar, StatusPill, type StatusTone } from "@/components/shared/atoms";
import { ChartFrame, ChartTooltip } from "@/components/charts/chart-frame";
import { resolveIcon } from "@/lib/icons";

function greetingForHour(hour: number): string {
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const BUDGET_TONE: Record<BudgetProgress["status"], StatusTone> = {
  inactive: "neutral",
  "on-track": "success",
  warning: "warning",
  exceeded: "danger",
};

const BUDGET_LABEL: Record<BudgetProgress["status"], string> = {
  inactive: "Inactive",
  "on-track": "On track",
  warning: "Near limit",
  exceeded: "Over budget",
};

function DeltaNote({
  change,
  hasPrevious,
  goodWhenUp = true,
  previousLabel = "previous period",
}: {
  change: number | null;
  hasPrevious: boolean;
  goodWhenUp?: boolean;
  previousLabel?: string;
}) {
  if (!hasPrevious) {
    return <span className="text-xs text-muted-foreground">No earlier period to compare</span>;
  }
  if (change === null) {
    return <span className="text-xs text-muted-foreground">No activity in the {previousLabel}</span>;
  }
  const rounded = Math.abs(change) < 0.05 ? 0 : Math.abs(change);
  const flat = rounded === 0;
  const up = change > 0;
  const good = flat ? null : up === goodWhenUp;
  const Icon = flat ? Minus : up ? TrendingUp : TrendingDown;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs">
      <span
        className={cn(
          "inline-flex items-center gap-1 font-medium",
          good === null ? "text-muted-foreground" : good ? "text-success" : "text-[color-mix(in_oklch,var(--destructive),black_15%)] dark:text-destructive",
        )}
      >
        <Icon className="size-3.5" aria-hidden />
        {flat ? "No change" : `${rounded < 10 ? rounded.toFixed(1) : Math.round(rounded)}%`}
        <span className="sr-only">{flat ? "" : up ? "increase" : "decrease"}</span>
      </span>
      <span className="text-muted-foreground">vs {previousLabel}</span>
    </span>
  );
}

function SummaryCard({
  label,
  value,
  icon: Icon,
  note,
  emphasis = false,
  footer,
}: {
  label: string;
  value: string;
  icon: typeof Wallet;
  note?: React.ReactNode;
  emphasis?: boolean;
  footer?: React.ReactNode;
}) {
  return (
    <Card className={cn("gap-0 py-0", emphasis && "bg-primary text-primary-foreground ring-primary")}>
      <div className="flex flex-col gap-2 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <p className={cn("text-xs font-medium tracking-wide uppercase", emphasis ? "text-primary-foreground/70" : "text-muted-foreground")}>{label}</p>
          <span
            className={cn(
              "flex size-8 items-center justify-center rounded-lg",
              emphasis ? "bg-primary-foreground/10 text-primary-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden />
          </span>
        </div>
        <p className="tabular text-[26px] leading-tight font-semibold tracking-tight sm:text-[28px]">{value}</p>
        {note ? <div className={cn("leading-snug", emphasis ? "text-primary-foreground/75" : "")}>{note}</div> : null}
        {footer}
      </div>
    </Card>
  );
}

export function DashboardView() {
  const data = useAppData();
  const formatters = useFormatters();
  const router = useRouter();
  const period = useUIStore((state) => state.period);
  const customRange = useUIStore((state) => state.customRange);
  const setPeriod = useUIStore((state) => state.setPeriod);
  const openTransactionDialog = useUIStore((state) => state.openTransactionDialog);
  const setQuickExpenseOpen = useUIStore((state) => state.setQuickExpenseOpen);

  const [now] = useState(() => new Date());
  const today = toIsoDate(now);
  const range = useMemo(() => resolvePeriod(period, customRange ?? undefined, now), [period, customRange, now]);

  // A manual grouping choice only applies to the period length it was made for.
  const [granularitySelection, setGranularitySelection] = useState<{ days: number; value: SeriesGranularity } | null>(null);
  const granularity: SeriesGranularity =
    granularitySelection && granularitySelection.days === range.days
      ? granularitySelection.value
      : range.days <= 31
        ? "daily"
        : range.days <= 92
          ? "weekly"
          : "monthly";
  const [comparePrevious, setComparePrevious] = useState(false);
  const [recordingId, setRecordingId] = useState<string | null>(null);

  const derived = useMemo(() => {
    if (!data) return null;
    const context = createConversionContext(data.exchangeRates, data.preferences.baseCurrency);
    const categoriesById = new Map(data.categories.map((category) => [category.id, category]));
    const accountsById = new Map(data.accounts.map((account) => [account.id, account]));
    const activeAccounts = data.accounts.filter((account) => !account.archived);
    const balances = withAccountBalances(activeAccounts, data.transactions);
    const total = calculateTotalBalance(data.accounts, data.transactions, context);
    const current = summarizeCashFlow(data.transactions, range, context);
    const previous = summarizeCashFlow(data.transactions, range.previous, context);
    const series = buildSeries(data.transactions, range, context, granularity, data.preferences.firstDayOfWeek);
    const previousSeries = buildSeries(data.transactions, range.previous, context, granularity, data.preferences.firstDayOfWeek);
    const categories = categoryBreakdown(data.transactions, range, context, data.categories);
    const budgets = data.budgets
      .map((budget) => calculateBudgetProgress(budget, data.transactions, now, context.convert))
      .filter((row) => row.window !== null)
      .sort((a, b) => {
        const weight = { exceeded: 0, warning: 1, "on-track": 2, inactive: 3 } as const;
        return weight[a.status] - weight[b.status] || (b.percentUsed ?? 0) - (a.percentUsed ?? 0);
      });
    const upcoming = getUpcomingPayments(data.recurringPayments, today, 14).slice(0, 5);
    const goals = data.savingsGoals
      .filter((goal) => goal.status !== "archived")
      .map((goal) => calculateGoalProgress(goal, data.savingsContributions, now))
      .slice(0, 3);
    const insights = buildInsights(data, range, now).slice(0, 3);
    const hasActivity = current.transactionCount > 0 || categories.length > 0;
    return {
      context,
      categoriesById,
      accountsById,
      balances,
      total,
      current,
      previous,
      series,
      previousSeries,
      categories,
      budgets,
      upcoming,
      goals,
      insights,
      hasActivity,
    };
  }, [data, range, granularity, now, today]);

  if (!data || !derived) return null;

  const { total, current, previous, series, previousSeries, categories, budgets, upcoming, goals, insights, hasActivity, categoriesById, accountsById } = derived;
  const base = data.preferences.baseCurrency;
  const firstName = data.preferences.displayName.trim().split(/\s+/)[0] ?? "";
  const prevLabel = range.preset === "this-month" ? "previous month" : "previous period";

  const chartData = series.map((bucket, index) => ({
    ...bucket,
    previousExpenseMinor: comparePrevious ? (previousSeries[index]?.expenseMinor ?? null) : null,
  }));
  const labelMap = new Map(series.map((bucket) => [bucket.label, bucket.fullLabel]));
  const chartEmpty = series.every((bucket) => bucket.incomeMinor === 0 && bucket.expenseMinor === 0);

  const onRecord = async (ruleId: string, name: string) => {
    setRecordingId(ruleId);
    try {
      const { transaction } = await recordRecurringPayment(ruleId);
      toast.success(`${name} recorded`, {
        description: `${formatters.formatMoney(transaction.amountMinor, transaction.currency)} added as a ${transaction.type} on ${formatters.formatDate(transaction.date)}.`,
      });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setRecordingId(null);
    }
  };

  // Brand-new workspace with nothing in it yet.
  if (data.accounts.length === 0 || (!hasActivity && data.transactions.length === 0)) {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <p className="text-[11px] font-medium tracking-[0.16em] text-muted-foreground uppercase">{formatLongDate(today)}</p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">
            {greetingForHour(now.getHours())}
            {firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="text-sm text-muted-foreground">Your workspace is ready. Add an account or load a realistic demo to see PocketLedger at work.</p>
        </div>
        <Card className="py-2">
          <CardContent className="pt-6">
            <EmptyState
              icon={Wallet}
              title="No financial activity yet"
              description="PocketLedger works entirely from your local data. Create your first account and start recording, import a bank CSV, or load a fully populated demo workspace in Settings → Data."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => router.push("/app/accounts?new=1")}>
                    <Plus className="size-4" aria-hidden />
                    Add your first account
                  </Button>
                  <Button variant="outline" onClick={() => openTransactionDialog({ defaults: { type: "expense" } })}>
                    <ArrowDownLeft className="size-4" aria-hidden />
                    Add a transaction
                  </Button>
                  <Button variant="outline" onClick={() => router.push("/app/settings?tab=data")}>
                    <SparkleIcon />
                    Load sample data
                  </Button>
                </div>
              }
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Greeting */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-medium tracking-[0.16em] text-muted-foreground uppercase">
            {formatLongDate(today)} · {range.label}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[30px]">
            {greetingForHour(now.getHours())}
            {firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Here is where your money stands for <span className="font-medium text-foreground">{range.label.toLowerCase()}</span>
            {range.hasComparablePrevious ? `, compared with ${prevLabel} (${formatters.formatShortDate(range.previous.start)} – ${formatters.formatShortDate(range.previous.end)}).` : "."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" onClick={() => setQuickExpenseOpen(true)}>
            <Zap className="size-4" aria-hidden />
            Quick expense
          </Button>
          <Button size="lg" onClick={() => openTransactionDialog({ defaults: { type: "expense" } })}>
            <Plus className="size-4" aria-hidden />
            Add transaction
          </Button>
        </div>
      </div>

      {/* Quick action rail */}
      <div className="scrollbar-thin -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {[
          { label: "Add income", icon: ArrowUpRight, run: () => openTransactionDialog({ defaults: { type: "income" } }) },
          { label: "Transfer money", icon: ArrowLeftRight, run: () => openTransactionDialog({ defaults: { type: "transfer" } }) },
          { label: "Import CSV", icon: Upload, run: () => router.push("/app/transactions?import=1") },
          { label: "Create budget", icon: BarChart3, run: () => router.push("/app/budgets?new=1") },
          { label: "Create savings goal", icon: Target, run: () => router.push("/app/goals?new=1") },
        ].map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.label}
              type="button"
              onClick={action.run}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors outline-none hover:border-primary/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Icon className="size-3.5" aria-hidden />
              {action.label}
            </button>
          );
        })}
      </div>

      {total.unconverted.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-xl border border-info/25 bg-info/[0.06] px-4 py-3 text-xs leading-relaxed text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            <span className="font-medium text-foreground">Separate currency balances: </span>
            {total.unconverted.map((row) => `${formatters.formatMoney(row.totalMinor, row.currency)} (${row.currency})`).join(", ")} — not added to the total because no manual exchange rate is set.
          </p>
          <Button asChild size="sm" variant="outline" className="shrink-0">
            <Link href="/app/settings?tab=regional">Set exchange rate</Link>
          </Button>
        </div>
      ) : null}

      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          label="Total balance"
          value={formatters.formatMoney(total.totalMinor, base)}
          icon={Wallet}
          emphasis
          note={
            <span className="text-xs text-primary-foreground/75">
              Across {derived.balances.length} active {derived.balances.length === 1 ? "account" : "accounts"}
              {total.converted ? " · foreign balances converted at your manual rates" : ""}
            </span>
          }
          footer={
            total.byCurrency.length > 1 ? (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {total.byCurrency.slice(0, 4).map((row) => (
                  <span key={row.currency} className="tabular rounded-full bg-primary-foreground/10 px-2 py-0.5 text-[11px] font-medium">
                    {formatters.formatMoney(row.totalMinor, row.currency)}
                  </span>
                ))}
              </div>
            ) : undefined
          }
        />
        <SummaryCard
          label="Income"
          value={formatters.formatMoney(current.incomeMinor, base)}
          icon={ArrowUpRight}
          note={<DeltaNote change={percentChange(current.incomeMinor, previous.incomeMinor)} hasPrevious={range.hasComparablePrevious} goodWhenUp previousLabel={prevLabel} />}
        />
        <SummaryCard
          label="Expenses"
          value={formatters.formatMoney(current.expensesMinor, base)}
          icon={ArrowDownLeft}
          note={
            <div className="space-y-1">
              <DeltaNote change={percentChange(current.expensesMinor, previous.expensesMinor)} hasPrevious={range.hasComparablePrevious} goodWhenUp={false} previousLabel={prevLabel} />
              {current.refundsMinor > 0 ? (
                <p className="text-[11px] text-muted-foreground">Net of {formatters.formatMoney(current.refundsMinor, base)} in refunds</p>
              ) : null}
            </div>
          }
        />
        <SummaryCard
          label="Net cash flow"
          value={formatters.formatMoney(current.netMinor, base, { signDisplay: "exceptZero" })}
          icon={current.netMinor >= 0 ? PiggyBank : CreditCard}
          note={
            <div className="space-y-1">
              <DeltaNote change={percentChange(current.netMinor, previous.netMinor)} hasPrevious={range.hasComparablePrevious} goodWhenUp previousLabel={prevLabel} />
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                {current.savingsRate !== null
                  ? `Savings rate ${Math.round(current.savingsRate)}% = net cash flow ÷ income. `
                  : "Savings rate needs income in this period. "}
                Transfers excluded.
              </p>
            </div>
          }
        />
      </div>

      {/* Spending overview + categories */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="gap-4 lg:col-span-2">
          <CardHeader className="gap-1">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>Spending overview</CardTitle>
                <CardDescription>Income and net expenses from real transactions in {range.label.toLowerCase()}.</CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <div role="group" aria-label="Chart grouping" className="flex rounded-lg bg-muted p-0.5">
                  {(["daily", "weekly", "monthly"] as SeriesGranularity[]).map((option) => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={granularity === option}
                      onClick={() => setGranularitySelection({ days: range.days, value: option })}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        granularity === option ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {option}
                    </button>
                  ))}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={comparePrevious ? "secondary" : "ghost"}
                  aria-pressed={comparePrevious}
                  onClick={() => setComparePrevious((value) => !value)}
                  disabled={!range.hasComparablePrevious}
                >
                  Compare
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ backgroundColor: "var(--chart-1)" }} aria-hidden />
                Income
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ backgroundColor: "var(--chart-4)" }} aria-hidden />
                Expenses (net of refunds)
              </span>
              {comparePrevious ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-3 rounded-full" style={{ backgroundColor: "var(--muted-foreground)" }} aria-hidden />
                  Previous period expenses
                </span>
              ) : null}
            </div>
            <ChartFrame
              title="Income versus expenses"
              summaryLabel={base}
              description={`Buckets grouped ${granularity}. ${comparePrevious ? "The dashed line overlays the previous equivalent period by bucket position." : ""}`}
              empty={chartEmpty}
              emptyTitle="No activity in this period"
              emptyDescription="There are no income or expense transactions between these dates. Add a transaction or pick another reporting period in the header."
              summary={series.map((bucket) => ({
                label: bucket.fullLabel,
                value: `Income ${formatters.formatMoney(bucket.incomeMinor, base)}; expenses ${formatters.formatMoney(bucket.expenseMinor, base)}`,
              }))}
            >
              <div className="h-[270px] w-full sm:h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="22%">
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickMargin={8} minTickGap={18} />
                    <YAxis
                      width={58}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                      tickFormatter={(value: number) => formatters.formatCompact(value)}
                    />
                    <Tooltip
                      cursor={{ fill: "var(--muted)", opacity: 0.45 }}
                      content={
                        <ChartTooltip
                          formatValue={(value) => formatters.formatMoney(value, base)}
                          formatLabel={(label) => labelMap.get(String(label)) ?? String(label)}
                        />
                      }
                    />
                    <Bar dataKey="incomeMinor" name="Income" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={22} />
                    <Bar dataKey="expenseMinor" name="Expenses" fill="var(--chart-4)" radius={[4, 4, 0, 0]} maxBarSize={22} />
                    {comparePrevious ? (
                      <Line
                        type="monotone"
                        dataKey="previousExpenseMinor"
                        name="Previous expenses"
                        stroke="var(--muted-foreground)"
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        dot={false}
                        connectNulls
                      />
                    ) : null}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </ChartFrame>
          </CardContent>
        </Card>

        <Card className="gap-4">
          <CardHeader className="gap-1">
            <CardTitle>Where the money went</CardTitle>
            <CardDescription>Net spending by category · {range.label.toLowerCase()}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {categories.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="No spending in this period"
                description="Expenses and refunds recorded between these dates will be grouped here by category."
                className="min-h-[240px]"
              />
            ) : (
              <ul className="space-y-3">
                {categories.slice(0, 6).map((row, index) => (
                  <li key={row.categoryId ?? "uncategorized"}>
                    <Link
                      href={`/app/transactions?category=${row.categoryId ?? "none"}&from=${range.start}&to=${range.end}`}
                      className="group block space-y-1.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={`${row.name}: ${formatters.formatMoney(row.spentMinor, base)} across ${row.count} transactions. Open filtered transactions`}
                    >
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <CategoryLabel name={row.name} color={row.color} icon={row.icon} className="font-medium group-hover:text-primary" />
                        <span className="tabular shrink-0 font-medium">{formatters.formatMoney(row.spentMinor, base)}</span>
                      </div>
                      <div className="flex items-center gap-3 pl-8">
                        <ProgressBar value={row.share} className="h-1.5 flex-1" label={`${row.name} share of spending`} />
                        <span className="tabular w-24 shrink-0 text-right text-[11px] text-muted-foreground">
                          {row.share.toFixed(0)}% · {row.count} {row.count === 1 ? "txn" : "txns"}
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
          <CardFooter className="mt-auto border-border/70 bg-transparent text-xs text-muted-foreground">
            <Link href={`/app/transactions?from=${range.start}&to=${range.end}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              All transactions in this period <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </CardFooter>
        </Card>
      </div>

      {/* Budgets, upcoming payments, goals */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card className="gap-4">
          <CardHeader className="gap-1">
            <CardTitle>Budget progress</CardTitle>
            <CardDescription>Current period for each active budget.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {budgets.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="No active budgets"
                description="Set a monthly limit for a category or an overall spending cap to track it here."
                action={
                  <Button size="sm" variant="outline" onClick={() => router.push("/app/budgets?new=1")}>
                    Create budget
                  </Button>
                }
              />
            ) : (
              budgets.slice(0, 4).map((progress) => {
                const { budget } = progress;
                return (
                  <div key={budget.id} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Link href="/app/budgets" className="truncate text-sm font-medium hover:text-primary hover:underline">
                        {budget.name}
                      </Link>
                      <StatusPill tone={BUDGET_TONE[progress.status]}>{BUDGET_LABEL[progress.status]}</StatusPill>
                    </div>
                    <ProgressBar
                      value={progress.percentUsed ?? 0}
                      tone={progress.status === "exceeded" ? "danger" : progress.status === "warning" ? "warning" : "default"}
                      label={`${budget.name} budget usage`}
                    />
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="tabular">
                        {formatters.formatMoney(progress.spentMinor, budget.currency)} of {formatters.formatMoney(budget.amountMinor, budget.currency)}
                      </span>
                      <span className="tabular font-medium text-foreground">
                        {progress.percentUsed === null ? "—" : `${Math.round(progress.percentUsed)}%`}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {!progress.hasSpending
                        ? "No spending recorded in this period yet."
                        : progress.remainingMinor >= 0
                          ? `${formatters.formatMoney(progress.remainingMinor, budget.currency)} left in ${progress.window?.label ?? "this period"}.`
                          : `${formatters.formatMoney(Math.abs(progress.remainingMinor), budget.currency)} over the limit for ${progress.window?.label ?? "this period"}.`}
                    </p>
                  </div>
                );
              })
            )}
          </CardContent>
          <CardFooter className="mt-auto border-border/70 bg-transparent">
            <Link href="/app/budgets" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              Manage budgets <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </CardFooter>
        </Card>

        <Card className="gap-4">
          <CardHeader className="gap-1">
            <CardTitle>Upcoming payments</CardTitle>
            <CardDescription>Next 14 days, including anything overdue.</CardDescription>
          </CardHeader>
          <CardContent>
            {upcoming.length === 0 ? (
              <EmptyState
                icon={Repeat}
                title="Nothing due in the next two weeks"
                description="Active recurring bills, subscriptions, and expected income appear here as their due dates approach."
                action={
                  <Button size="sm" variant="outline" onClick={() => router.push("/app/recurring?new=1")}>
                    Add recurring payment
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-border/70">
                {upcoming.map((row) => {
                  const overdue = row.status === "overdue";
                  const isIncome = row.rule.type === "income";
                  return (
                    <li key={row.rule.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                      <span
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-lg",
                          overdue ? "bg-destructive/10 text-destructive" : isIncome ? "bg-success/10 text-success" : "bg-muted text-muted-foreground",
                        )}
                      >
                        {isIncome ? <Landmark className="size-4" aria-hidden /> : overdue ? <CircleAlert className="size-4" aria-hidden /> : <Clock className="size-4" aria-hidden />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{row.rule.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {overdue
                            ? `Overdue since ${formatters.formatShortDate(row.dueDate)} (${Math.abs(row.daysUntil)}d)`
                            : row.status === "due-today"
                              ? "Due today"
                              : `Due ${formatters.formatShortDate(row.dueDate)} · in ${row.daysUntil}d`}
                          {" · "}
                          {isIncome ? "expected income" : (row.rule.frequency === "monthly" ? "monthly" : row.rule.frequency)}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Money
                          amountMinor={isIncome ? row.rule.amountMinor : row.rule.amountMinor}
                          currency={row.rule.currency}
                          className={cn("text-sm font-medium", isIncome && "text-success")}
                        />
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={recordingId === row.rule.id}
                          onClick={() => void onRecord(row.rule.id, row.rule.name)}
                          aria-label={`Record ${row.rule.name} payment`}
                        >
                          {recordingId === row.rule.id ? "Saving…" : isIncome ? "Record" : "Mark paid"}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
          <CardFooter className="mt-auto border-border/70 bg-transparent">
            <Link href="/app/recurring" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              All recurring payments <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </CardFooter>
        </Card>

        <Card className="gap-4 md:col-span-2 xl:col-span-1">
          <CardHeader className="gap-1">
            <CardTitle>Savings goals</CardTitle>
            <CardDescription>Progress from your contribution ledger.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {goals.length === 0 ? (
              <EmptyState
                icon={Target}
                title="No savings goals yet"
                description="Create a goal such as an emergency fund or a new laptop, then add contributions to watch progress build."
                action={
                  <Button size="sm" variant="outline" onClick={() => router.push("/app/goals?new=1")}>
                    Create goal
                  </Button>
                }
              />
            ) : (
              goals.map((progress) => {
                const Icon = resolveIcon(progress.goal.icon);
                return (
                  <Link
                    key={progress.goal.id}
                    href={`/app/goals?focus=${progress.goal.id}`}
                    className="group block space-y-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `color-mix(in srgb, ${progress.goal.color} 16%, transparent)`, color: progress.goal.color }}>
                          <Icon className="size-3.5" aria-hidden />
                        </span>
                        <span className="truncate group-hover:text-primary">{progress.goal.name}</span>
                      </span>
                      <span className="tabular shrink-0 text-xs font-medium">{Math.round(progress.barPercent)}%</span>
                    </div>
                    <ProgressBar value={progress.barPercent} label={`${progress.goal.name} progress`} />
                    <p className="tabular text-[11px] text-muted-foreground">
                      {formatters.formatMoney(progress.savedMinor, progress.goal.currency)} saved of {formatters.formatMoney(progress.targetMinor, progress.goal.currency)}
                      {progress.remainingMinor > 0 ? ` · ${formatters.formatMoney(progress.remainingMinor, progress.goal.currency)} to go` : " · target reached"}
                    </p>
                  </Link>
                );
              })
            )}
          </CardContent>
          <CardFooter className="mt-auto border-border/70 bg-transparent">
            <Link href="/app/goals" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              All savings goals <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </CardFooter>
        </Card>
      </div>

      {/* Recent transactions + insights */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="gap-3 lg:col-span-2">
          <CardHeader className="gap-1">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>Recent transactions</CardTitle>
                <CardDescription>The latest activity across every account.</CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href="/app/transactions">View all</Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {data.transactions.length === 0 ? (
              <EmptyState
                icon={ReceiptText}
                title="No transactions yet"
                description="Add your first expense or import a CSV to start building your ledger."
              />
            ) : (
              <ul className="divide-y divide-border/70">
                {data.transactions.slice(0, 6).map((tx) => {
                  const category = tx.categoryId ? categoriesById.get(tx.categoryId) : undefined;
                  const account = accountsById.get(tx.accountId);
                  const destination = tx.transferAccountId ? accountsById.get(tx.transferAccountId) : undefined;
                  const Icon = resolveIcon(category?.icon ?? (tx.type === "transfer" ? "repeat" : "circle-ellipsis"));
                  const inflow = tx.type === "income" || tx.type === "refund";
                  return (
                    <li key={tx.id}>
                      <button
                        type="button"
                        onClick={() => openTransactionDialog({ transactionId: tx.id })}
                        className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={`Edit ${tx.type}: ${tx.description}, ${formatters.formatMoney(tx.amountMinor, tx.currency)}`}
                      >
                        <span
                          className="flex size-9 shrink-0 items-center justify-center rounded-lg"
                          style={{
                            backgroundColor: `color-mix(in srgb, ${category?.color ?? "#5C6B7A"} 16%, transparent)`,
                            color: category?.color ?? "#5C6B7A",
                          }}
                        >
                          <Icon className="size-4" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="truncate text-sm font-medium">{tx.description}</span>
                            {tx.type === "transfer" ? <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">Transfer</Badge> : null}
                            {tx.type === "refund" ? <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">Refund</Badge> : null}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {category?.name ?? (tx.type === "transfer" ? "Transfer" : "Uncategorized")} ·{" "}
                            {tx.type === "transfer" && destination ? `${account?.name ?? "Unknown"} → ${destination.name}` : (account?.name ?? "Unknown account")} ·{" "}
                            {formatters.formatDate(tx.date)}
                          </span>
                        </span>
                        <Money
                          amountMinor={inflow ? tx.amountMinor : -tx.amountMinor}
                          currency={tx.currency}
                          signDisplay="exceptZero"
                          className={cn("shrink-0 text-sm font-semibold", inflow ? "text-success" : "text-foreground")}
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="gap-4">
          <CardHeader className="gap-1">
            <CardTitle className="flex items-center gap-2">
              <Lightbulb className="size-4 text-primary" aria-hidden />
              Smart insights
            </CardTitle>
            <CardDescription>Rule-based observations computed locally from your data — no AI service involved.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {insights.length === 0 ? (
              <EmptyState
                icon={Lightbulb}
                title="Not enough data to compare yet"
                description="PocketLedger only states an observation when the underlying numbers exist. Once this period (and a previous one) has activity, insights will appear here."
              />
            ) : (
              insights.map((insight) => <InsightRow key={insight.id} insight={insight} />)
            )}
          </CardContent>
          <CardFooter className="mt-auto border-border/70 bg-transparent">
            <Link href="/app/insights" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              All insights &amp; forecast <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}

function SparkleIcon() {
  return <Upload className="size-4" aria-hidden />;
}

export function InsightSeverityIcon({ severity }: { severity: Insight["severity"] }) {
  const map = {
    positive: { icon: CircleCheck, className: "bg-success/10 text-success" },
    neutral: { icon: Lightbulb, className: "bg-muted text-muted-foreground" },
    warning: { icon: TriangleAlert, className: "bg-warning/15 text-warning" },
    critical: { icon: CircleAlert, className: "bg-destructive/10 text-destructive" },
  } as const;
  const meta = map[severity];
  const Icon = meta.icon;
  return (
    <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg", meta.className)}>
      <Icon className="size-4" aria-hidden />
    </span>
  );
}

function InsightRow({ insight }: { insight: Insight }) {
  return (
    <article className="flex gap-3">
      <InsightSeverityIcon severity={insight.severity} />
      <div className="min-w-0 flex-1 space-y-1">
        <h3 className="text-sm leading-snug font-medium">{insight.title}</h3>
        <p className="text-xs leading-relaxed text-muted-foreground">{insight.description}</p>
        <details className="group text-xs">
          <summary className="inline cursor-pointer list-none font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
            How this was calculated
          </summary>
          <p className="mt-1 rounded-lg bg-muted/60 px-2.5 py-2 leading-relaxed text-muted-foreground">{insight.reason}</p>
        </details>
        {insight.href ? (
          <Button asChild size="sm" variant="link" className="h-auto px-0 text-xs">
            <Link href={insight.href}>{insight.hrefLabel ?? "Open"}</Link>
          </Button>
        ) : null}
      </div>
    </article>
  );
}

/** Exported for the Insights page so both surfaces show insights identically. */
export { InsightRow };
