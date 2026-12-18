"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  ChartLine,
  PiggyBank,
  ReceiptText,
  Repeat,
  Target,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAppData } from "@/hooks/use-app-data";
import { useFormatters } from "@/hooks/use-format";
import { useUIStore } from "@/stores/ui-store";
import { PERIOD_LABELS, PERIOD_PRESETS, resolvePeriod, type PeriodPreset } from "@/lib/dates/periods";
import { createConversionContext } from "@/lib/calculations/currency";
import {
  buildSeries,
  categoryBreakdown,
  merchantBreakdown,
  percentChange,
  summarizeCashFlow,
} from "@/lib/calculations/transactions";
import {
  calculateBudgetProgress,
  calculateBudgetSpending,
  getPreviousBudgetWindow,
} from "@/lib/calculations/budgets";
import { calculateGoalProgress } from "@/lib/calculations/goals";
import { monthlyEquivalentMinor, yearlyEquivalentMinor } from "@/lib/calculations/recurring";
import { formatShortDate, toIsoDate } from "@/lib/formatting/date";
import { cn } from "@/lib/utils";
import type { CurrencyCode, TransactionType } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CategoryLabel, EmptyState, PageHeader, ProgressBar, StatusPill } from "@/components/shared/atoms";
import { ChartFrame, ChartTooltip, chartColor } from "@/components/charts/chart-frame";

const TYPE_OPTIONS: { value: "all" | TransactionType; label: string }[] = [
  { value: "all", label: "All transaction types" },
  { value: "expense", label: "Expenses only" },
  { value: "income", label: "Income only" },
  { value: "refund", label: "Refunds only" },
  { value: "transfer", label: "Transfers only" },
];

export function ReportsView() {
  const data = useAppData();
  const formatters = useFormatters();
  const openTransactionDialog = useUIStore((state) => state.openTransactionDialog);
  const [now] = useState(() => new Date());

  const [preset, setPreset] = useState<PeriodPreset>("last-3-months");
  const [customStart, setCustomStart] = useState(toIsoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
  const [customEnd, setCustomEnd] = useState(toIsoDate(now));
  const [accountFilter, setAccountFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState<"all" | TransactionType>("all");

  const range = useMemo(
    () => resolvePeriod(preset, preset === "custom" ? { start: customStart, end: customEnd } : undefined, now),
    [preset, customStart, customEnd, now],
  );

  const derived = useMemo(() => {
    if (!data) return null;
    const context = createConversionContext(data.exchangeRates, data.preferences.baseCurrency);
    const categoriesById = new Map(data.categories.map((category) => [category.id, category]));
    const accountsById = new Map(data.accounts.map((account) => [account.id, account]));

    const inRange = (date: string) => date >= range.start && date <= range.end;
    const datesOnly = data.transactions.filter((tx) => inRange(tx.date));

    const filtered = datesOnly.filter((tx) => {
      if (accountFilter !== "all" && tx.accountId !== accountFilter && tx.transferAccountId !== accountFilter) return false;
      if (categoryFilter === "none") {
        if (tx.categoryId !== null || tx.type === "transfer") return false;
      } else if (categoryFilter !== "all" && tx.categoryId !== categoryFilter) return false;
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      return true;
    });

    // The previous-period window uses the same account/category/type filters.
    const previousFiltered = data.transactions.filter((tx) => {
      if (tx.date < range.previous.start || tx.date > range.previous.end) return false;
      if (accountFilter !== "all" && tx.accountId !== accountFilter && tx.transferAccountId !== accountFilter) return false;
      if (categoryFilter === "none") {
        if (tx.categoryId !== null || tx.type === "transfer") return false;
      } else if (categoryFilter !== "all" && tx.categoryId !== categoryFilter) return false;
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      return true;
    });

    const monthly = buildSeries(filtered, range, context, "monthly", data.preferences.firstDayOfWeek);
    const current = summarizeCashFlow(filtered, range, context);
    const previous = summarizeCashFlow(previousFiltered, range.previous, context);

    const transfers = filtered.filter((tx) => tx.type === "transfer");
    let transferMovedMinor = 0;
    let unconvertedTransfers = 0;
    for (const tx of transfers) {
      const converted = context.toBase(tx.amountMinor, tx.currency);
      if (converted === null) unconvertedTransfers += 1;
      else transferMovedMinor += converted;
    }

    const categories = categoryBreakdown(filtered, range, context, data.categories);
    const merchants = merchantBreakdown(filtered, range, context, 8);

    const reference = parseISO(range.end);
    const budgetRows = data.budgets.map((budget) => {
      const progress = calculateBudgetProgress(budget, data.transactions, reference, context.convert);
      const previousSpent = progress.window
        ? calculateBudgetSpending(budget, data.transactions, getPreviousBudgetWindow(budget, progress.window), context.convert).spentMinor
        : 0;
      return { progress, previousSpent };
    });

    const contributionIn = (start: string, end: string) => {
      let total = 0;
      let skipped = 0;
      for (const entry of data.savingsContributions) {
        if (entry.date < start || entry.date > end) continue;
        const converted = context.toBase(entry.amountMinor, entry.currency);
        if (converted === null) skipped += 1;
        else total += converted;
      }
      return { total, skipped };
    };
    const contribNow = contributionIn(range.start, range.end);
    const contribPrev = contributionIn(range.previous.start, range.previous.end);

    const contributionByMonth = new Map<string, number>();
    for (const entry of data.savingsContributions) {
      if (entry.date < range.start || entry.date > range.end) continue;
      const converted = context.toBase(entry.amountMinor, entry.currency);
      if (converted === null) continue;
      const key = entry.date.slice(0, 7);
      contributionByMonth.set(key, (contributionByMonth.get(key) ?? 0) + converted);
    }
    const savingsMonths = [...contributionByMonth.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, minor]) => ({ key: month, label: format(parseISO(`${month}-01`), "MMM yy"), fullLabel: format(parseISO(`${month}-01`), "MMMM yyyy"), minor }));

    const goalRows = data.savingsGoals
      .filter((goal) => goal.status !== "archived")
      .map((goal) => calculateGoalProgress(goal, data.savingsContributions, now));
    const totalGoalSaved = goalRows.reduce((sum, row) => sum + (context.toBase(row.savedMinor, row.goal.currency) ?? 0), 0);
    const totalGoalTarget = goalRows.reduce((sum, row) => sum + (context.toBase(row.targetMinor, row.goal.currency) ?? 0), 0);

    const activeExpenseRules = data.recurringPayments.filter((rule) => rule.status === "active" && rule.type === "expense");
    let recurringMonthly = 0;
    let recurringYearly = 0;
    let recurringUnconverted = 0;
    const byCategory = new Map<string, { name: string; color: string; minor: number; count: number }>();
    for (const rule of activeExpenseRules) {
      const monthlyEq = monthlyEquivalentMinor(rule.amountMinor, rule.frequency, rule.interval);
      const yearlyEq = yearlyEquivalentMinor(rule.amountMinor, rule.frequency, rule.interval);
      const m = context.toBase(monthlyEq, rule.currency);
      const y = context.toBase(yearlyEq, rule.currency);
      if (m === null || y === null) {
        recurringUnconverted += 1;
        continue;
      }
      recurringMonthly += m;
      recurringYearly += y;
      const category = rule.categoryId ? categoriesById.get(rule.categoryId) : undefined;
      const key = category?.id ?? "uncategorized";
      const bucket = byCategory.get(key) ?? { name: category?.name ?? "Uncategorized", color: category?.color ?? "#5C6B7A", minor: 0, count: 0 };
      bucket.minor += m;
      bucket.count += 1;
      byCategory.set(key, bucket);
    }
    const recurringRows = [...byCategory.values()].sort((a, b) => b.minor - a.minor);
    const recurringItems = activeExpenseRules
      .map((rule) => {
        const m = context.toBase(monthlyEquivalentMinor(rule.amountMinor, rule.frequency, rule.interval), rule.currency);
        return { rule, monthlyMinor: m };
      })
      .filter((row) => row.monthlyMinor !== null)
      .sort((a, b) => (b.monthlyMinor ?? 0) - (a.monthlyMinor ?? 0))
      .slice(0, 5);

    return {
      context,
      categoriesById,
      accountsById,
      filtered,
      monthly,
      current,
      previous,
      transfers,
      transferMovedMinor,
      unconvertedTransfers,
      categories,
      merchants,
      budgetRows,
      contribNow,
      contribPrev,
      savingsMonths,
      goalRows,
      totalGoalSaved,
      totalGoalTarget,
      activeExpenseRules,
      recurringMonthly,
      recurringYearly,
      recurringUnconverted,
      recurringRows,
      recurringItems,
    };
  }, [data, range, accountFilter, categoryFilter, typeFilter, now]);

  if (!data || !derived) return null;

  const base = data.preferences.baseCurrency;
  const money = (minor: number) => formatters.formatMoney(minor, base);
  const compact = (minor: number) => formatters.formatCompact(minor, base);
  const toBase = (minor: number, currency: CurrencyCode) => derived.context.toBase(minor, currency) ?? minor;
  const hasAnyActivity = data.transactions.length > 0;
  const isEmptyPeriod = derived.filtered.length === 0;
  const hasCashFlow = derived.monthly.some((bucket) => bucket.incomeMinor !== 0 || bucket.expenseMinor !== 0);
  const labelMap = new Map(derived.monthly.map((bucket) => [bucket.label, bucket.fullLabel]));
  const topCategories = derived.categories.filter((row) => row.spentMinor > 0).slice(0, 8);
  const savingsChange = derived.contribPrev.total > 0 ? percentChange(derived.contribNow.total, derived.contribPrev.total) : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & analytics"
        description="Explore actual income, spending, budgets, savings, and recurring costs for any period. Every chart is computed from your local ledger and mirrors the numbers in its accessible summary."
      />

      {!hasAnyActivity ? (
        <Card className="py-2">
          <CardContent className="pt-6">
            <EmptyState
              icon={ChartLine}
              title="No data to report yet"
              description="Add a few transactions or load the demo workspace from Settings → Data, and this page will fill with real charts, comparisons, and breakdowns."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => openTransactionDialog({ defaults: { type: "expense" } })}>Add transaction</Button>
                  <Button asChild variant="outline">
                    <Link href="/app/settings?tab=data">Load sample data</Link>
                  </Button>
                </div>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Filters */}
          <Card className="py-4">
            <CardContent className="grid gap-3 px-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="report-period" className="text-xs text-muted-foreground">Date range</Label>
                <Select value={preset} onValueChange={(value) => setPreset(value as PeriodPreset)}>
                  <SelectTrigger id="report-period" className="w-full" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PERIOD_PRESETS.map((option) => (
                      <SelectItem key={option} value={option}>
                        {PERIOD_LABELS[option]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {preset === "custom" ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="report-start" className="text-xs text-muted-foreground">From</Label>
                    <Input id="report-start" type="date" className="h-7 text-xs" value={customStart} max={customEnd} onChange={(event) => setCustomStart(event.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="report-end" className="text-xs text-muted-foreground">To</Label>
                    <Input id="report-end" type="date" className="h-7 text-xs" value={customEnd} min={customStart} onChange={(event) => setCustomEnd(event.target.value)} />
                  </div>
                </>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="report-account" className="text-xs text-muted-foreground">Account</Label>
                <Select value={accountFilter} onValueChange={setAccountFilter}>
                  <SelectTrigger id="report-account" className="w-full" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All accounts</SelectItem>
                    {data.accounts.map((account) => (
                      <SelectItem key={account.id} value={account.id}>
                        {account.name}
                        {account.archived ? " (archived)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-category" className="text-xs text-muted-foreground">Category</Label>
                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger id="report-category" className="w-full" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All categories</SelectItem>
                    <SelectItem value="none">Uncategorized</SelectItem>
                    {data.categories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name} · {category.type}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-type" className="text-xs text-muted-foreground">Transaction type</Label>
                <Select value={typeFilter} onValueChange={(value) => setTypeFilter(value as "all" | TransactionType)}>
                  <SelectTrigger id="report-type" className="w-full" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TYPE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2 lg:col-span-3 lg:col-start-2 flex items-end">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  <span className="font-medium text-foreground">{range.label}</span> · {formatShortDate(range.start)} – {formatShortDate(range.end)}
                  {range.hasComparablePrevious ? ` · compared with ${formatShortDate(range.previous.start)} – ${formatShortDate(range.previous.end)}` : ""}
                  {" · "}
                  {derived.filtered.length} {derived.filtered.length === 1 ? "transaction" : "transactions"} match. Budgets use all transactions and are evaluated at the range end date.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Headline numbers */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="gap-0 py-0">
              <div className="space-y-1 p-4">
                <p className="text-xs text-muted-foreground">Income in range</p>
                <p className="tabular text-[22px] font-semibold tracking-tight">{money(derived.current.incomeMinor)}</p>
                <p className="text-[11px] text-muted-foreground">Previous: {money(derived.previous.incomeMinor)}</p>
              </div>
            </Card>
            <Card className="gap-0 py-0">
              <div className="space-y-1 p-4">
                <p className="text-xs text-muted-foreground">Net expenses in range</p>
                <p className="tabular text-[22px] font-semibold tracking-tight">{money(derived.current.expensesMinor)}</p>
                <p className="text-[11px] text-muted-foreground">Refunds of {money(derived.current.refundsMinor)} already deducted</p>
              </div>
            </Card>
            <Card className="gap-0 py-0">
              <div className="space-y-1 p-4">
                <p className="text-xs text-muted-foreground">Net cash flow</p>
                <p className={cn("tabular text-[22px] font-semibold tracking-tight", derived.current.netMinor < 0 && "text-destructive")}>
                  {formatters.formatMoney(derived.current.netMinor, base, { signDisplay: "exceptZero" })}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {derived.current.savingsRate !== null ? `Savings rate ${Math.round(derived.current.savingsRate)}%` : "No income to form a savings rate"}
                </p>
              </div>
            </Card>
            <Card className="gap-0 py-0">
              <div className="space-y-1 p-4">
                <p className="text-xs text-muted-foreground">Average daily spending</p>
                <p className="tabular text-[22px] font-semibold tracking-tight">{money(Math.round(derived.current.expensesMinor / Math.max(1, range.days)))}</p>
                <p className="text-[11px] text-muted-foreground">Net expenses ÷ {range.days} days in the range</p>
              </div>
            </Card>
          </div>

          {isEmptyPeriod ? (
            <p className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
              No transactions match these filters in the selected dates. Charts below show empty states; budgets, savings, and recurring sections still use
              their own data where noted.
            </p>
          ) : null}

          {/* Income, expenses, and net */}
          <Card className="gap-4">
            <CardHeader className="gap-1">
              <CardTitle>Income, expenses &amp; net cash flow</CardTitle>
              <CardDescription>Monthly buckets for the selected range and filters. Net line = income − net expenses.</CardDescription>
            </CardHeader>
            <CardContent>
              <ChartFrame
                title="Income, expenses, and net cash flow by month"
                summaryLabel={base}
                empty={!hasCashFlow}
                emptyTitle="No income or expenses in this range"
                emptyDescription="Try widening the date range, switching off a filter, or recording a transaction in this period."
                summary={derived.monthly.map((bucket) => ({
                  label: bucket.fullLabel,
                  value: `Income ${money(bucket.incomeMinor)} · Expenses ${money(bucket.expenseMinor)} · Net ${money(bucket.netMinor)}`,
                }))}
              >
                <div className="h-[300px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={derived.monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="24%">
                      <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickMargin={8} minTickGap={12} />
                      <YAxis width={60} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickFormatter={(value: number) => compact(value)} />
                      <Tooltip
                        cursor={{ fill: "var(--muted)", opacity: 0.45 }}
                        content={
                          <ChartTooltip
                            formatValue={(value) => formatters.formatMoney(value, base)}
                            formatLabel={(label) => labelMap.get(String(label)) ?? String(label)}
                          />
                        }
                      />
                      <ReferenceLine y={0} stroke="var(--border)" />
                      <Bar dataKey="incomeMinor" name="Income" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={26} />
                      <Bar dataKey="expenseMinor" name="Expenses" fill="var(--chart-4)" radius={[4, 4, 0, 0]} maxBarSize={26} />
                      <Line type="monotone" dataKey="netMinor" name="Net cash flow" stroke="var(--foreground)" strokeWidth={2} dot={{ r: 2.5, fill: "var(--foreground)" }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </ChartFrame>
            </CardContent>
          </Card>

          {/* Cash flow + category analysis */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="gap-4">
              <CardHeader className="gap-1">
                <CardTitle className="flex items-center gap-2">
                  <ArrowLeftRight className="size-4 text-muted-foreground" aria-hidden />
                  Cash flow
                </CardTitle>
                <CardDescription>How money moved during {range.label.toLowerCase()}.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <ChartFrame
                  title="Net cash flow by month"
                  summaryLabel={base}
                  empty={!hasCashFlow}
                  emptyTitle="No cash flow to show"
                  emptyDescription="Income and expenses recorded in this range will form net cash flow here."
                  summary={derived.monthly.map((bucket) => ({ label: bucket.fullLabel, value: money(bucket.netMinor) }))}
                >
                  <div className="h-[210px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={derived.monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickMargin={8} minTickGap={12} />
                        <YAxis width={58} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickFormatter={(value: number) => compact(value)} />
                        <Tooltip
                          cursor={{ fill: "var(--muted)", opacity: 0.45 }}
                          content={
                            <ChartTooltip
                              formatValue={(value) => formatters.formatMoney(value, base)}
                              formatLabel={(label) => labelMap.get(String(label)) ?? String(label)}
                            />
                          }
                        />
                        <ReferenceLine y={0} stroke="var(--muted-foreground)" />
                        <Bar dataKey="netMinor" name="Net cash flow" radius={[4, 4, 0, 0]} maxBarSize={30}>
                          {derived.monthly.map((bucket) => (
                            <Cell key={bucket.key} fill={bucket.netMinor >= 0 ? "var(--chart-1)" : "var(--chart-4)"} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </ChartFrame>

                <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted/40 p-3 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-muted-foreground">Money in</dt>
                    <dd className="tabular mt-0.5 font-semibold">{money(derived.current.incomeMinor)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Money out</dt>
                    <dd className="tabular mt-0.5 font-semibold">{money(derived.current.expensesMinor)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Net movement</dt>
                    <dd className={cn("tabular mt-0.5 font-semibold", derived.current.netMinor < 0 && "text-destructive")}>
                      {formatters.formatMoney(derived.current.netMinor, base, { signDisplay: "exceptZero" })}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Transfers between own accounts</dt>
                    <dd className="tabular mt-0.5 font-semibold">{derived.transfers.length} · {money(derived.transferMovedMinor)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Refunds</dt>
                    <dd className="tabular mt-0.5 font-semibold">{money(derived.current.refundsMinor)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Unconverted foreign rows</dt>
                    <dd className="tabular mt-0.5 font-semibold">{derived.current.unconvertedCount + derived.unconvertedTransfers}</dd>
                  </div>
                </dl>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  <span className="font-medium text-foreground">How transfers are handled:</span> transfers move money between accounts you own (including
                  cross-currency transfers). They appear in the transfer count above and in account balances, but they are excluded from income, expenses, and
                  net cash flow so your earnings are never inflated by moving your own money.
                </p>
                {derived.current.unconvertedCount + derived.unconvertedTransfers > 0 ? (
                  <p className="text-[11px] text-[color-mix(in_oklch,var(--warning),black_25%)] dark:text-warning">
                    {derived.current.unconvertedCount + derived.unconvertedTransfers} rows are in a currency without a manual exchange rate and are left out of
                    converted totals. Set a rate in Settings → Regional.
                  </p>
                ) : null}
              </CardContent>
            </Card>

            <Card className="gap-4">
              <CardHeader className="gap-1">
                <CardTitle className="flex items-center gap-2">
                  <BarChart3 className="size-4 text-muted-foreground" aria-hidden />
                  Category analysis
                </CardTitle>
                <CardDescription>Net spending by category (expenses minus refunds) · {range.label.toLowerCase()}.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <ChartFrame
                  title="Spending by category"
                  summaryLabel={base}
                  empty={topCategories.length === 0}
                  emptyTitle="No spending to analyse"
                  emptyDescription="Expense transactions in the selected range appear here by category, with refunds reducing the category they belong to."
                  summary={topCategories.map((row) => ({ label: row.name, value: `${money(row.spentMinor)} (${row.share.toFixed(1)}%)` }))}
                >
                  <div className="h-[230px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={topCategories} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                        <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="3 3" />
                        <XAxis type="number" tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickFormatter={(value: number) => compact(value)} />
                        <YAxis type="category" dataKey="name" width={104} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                        <Tooltip
                          cursor={{ fill: "var(--muted)", opacity: 0.45 }}
                          content={<ChartTooltip formatValue={(value) => formatters.formatMoney(value, base)} />}
                        />
                        <Bar dataKey="spentMinor" name="Spent" radius={[0, 4, 4, 0]} maxBarSize={18}>
                          {topCategories.map((row) => (
                            <Cell key={row.categoryId ?? "none"} fill={row.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </ChartFrame>

                {topCategories.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/50 hover:bg-muted/50">
                          <TableHead>Category</TableHead>
                          <TableHead className="text-right">Spent</TableHead>
                          <TableHead className="text-right">Share</TableHead>
                          <TableHead className="text-right">Txns</TableHead>
                          <TableHead className="text-right">Average</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {topCategories.map((row) => (
                          <TableRow key={row.categoryId ?? "uncategorized"}>
                            <TableCell>
                              {row.categoryId ? (
                                <Link href={`/app/transactions?category=${row.categoryId}`} className="hover:text-primary hover:underline">
                                  <CategoryLabel name={row.name} color={row.color} icon={row.icon} />
                                </Link>
                              ) : (
                                <Link href="/app/transactions?category=none" className="hover:text-primary hover:underline">
                                  <CategoryLabel name={row.name} color={row.color} icon={row.icon} />
                                </Link>
                              )}
                            </TableCell>
                            <TableCell className="tabular text-right text-xs font-medium">{money(row.spentMinor)}</TableCell>
                            <TableCell className="tabular text-right text-xs">{row.share.toFixed(1)}%</TableCell>
                            <TableCell className="tabular text-right text-xs text-muted-foreground">{row.count}</TableCell>
                            <TableCell className="tabular text-right text-xs text-muted-foreground">{money(Math.round(row.spentMinor / Math.max(1, row.count)))}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>

          {/* Merchant analysis + budget performance */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="gap-4">
              <CardHeader className="gap-1">
                <CardTitle>Merchant analysis</CardTitle>
                <CardDescription>Where spending is concentrated — top merchants by net spend with refunds deducted.</CardDescription>
              </CardHeader>
              <CardContent>
                {derived.merchants.length === 0 ? (
                  <EmptyState
                    icon={ReceiptText}
                    title="No merchants to rank yet"
                    description="Spending at named merchants in this range will be ranked here. Transfers and income are not included."
                  />
                ) : (
                  <ul className="space-y-3.5">
                    {derived.merchants.map((row, index) => (
                      <li key={row.merchant} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="tabular flex size-6 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold" style={{ backgroundColor: `color-mix(in oklch, var(--chart-${(index % 6) + 1}) 16%, transparent)` }}>
                              {index + 1}
                            </span>
                            <span className="truncate font-medium">{row.merchant}</span>
                          </span>
                          <span className="tabular shrink-0 font-medium">{money(row.spentMinor)}</span>
                        </div>
                        <div className="flex items-center gap-3 pl-8">
                          <ProgressBar value={row.share} className="h-1.5 flex-1" label={`${row.merchant} share of top-merchant spending`} />
                          <span className="tabular w-24 shrink-0 text-right text-[11px] text-muted-foreground">
                            {row.share.toFixed(1)}% · {row.count} {row.count === 1 ? "txn" : "txns"}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card className="gap-4">
              <CardHeader className="gap-1">
                <CardTitle>Budget performance</CardTitle>
                <CardDescription>
                  Each budget evaluated at {formatShortDate(range.end)}. Uses all transactions, independent of the account, category, and type filters above.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {derived.budgetRows.length === 0 ? (
                  <EmptyState
                    icon={BarChart3}
                    title="No budgets configured"
                    description="Create budgets to compare planned limits against actual spending and the previous period here."
                    action={
                      <Button asChild size="sm" variant="outline">
                        <Link href="/app/budgets?new=1">Create budget</Link>
                      </Button>
                    }
                  />
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/50 hover:bg-muted/50">
                          <TableHead>Budget</TableHead>
                          <TableHead className="text-right">Limit</TableHead>
                          <TableHead className="text-right">Actual</TableHead>
                          <TableHead className="text-right">Remaining</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {derived.budgetRows.map(({ progress, previousSpent }) => {
                          const { budget } = progress;
                          return (
                            <TableRow key={budget.id}>
                              <TableCell>
                                <p className="text-sm font-medium">{budget.name}</p>
                                <p className="text-[11px] text-muted-foreground">
                                  {progress.window ? `${progress.window.label} · previous ${money(toBase(previousSpent, budget.currency))}` : "Not active at this date"}
                                </p>
                              </TableCell>
                              <TableCell className="tabular text-right text-xs">{money(toBase(budget.amountMinor, budget.currency))}</TableCell>
                              <TableCell className="tabular text-right text-xs font-medium">{progress.window ? money(toBase(progress.spentMinor, budget.currency)) : "—"}</TableCell>
                              <TableCell className={cn("tabular text-right text-xs", progress.remainingMinor < 0 && "text-destructive")}>
                                {progress.window ? money(toBase(progress.remainingMinor, budget.currency)) : "—"}
                              </TableCell>
                              <TableCell>
                                {progress.status === "inactive" ? (
                                  <StatusPill>Inactive</StatusPill>
                                ) : progress.status === "exceeded" ? (
                                  <StatusPill tone="danger">Over budget</StatusPill>
                                ) : progress.status === "warning" ? (
                                  <StatusPill tone="warning">Near limit</StatusPill>
                                ) : (
                                  <StatusPill tone="success">On track</StatusPill>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
                <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                  Actual = eligible expenses minus refunds inside each budget’s own period window. Budgets are not filtered by the report’s account,
                  category, or type selectors.
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Savings performance */}
          <Card className="gap-4">
            <CardHeader className="gap-1">
              <CardTitle className="flex items-center gap-2">
                <Target className="size-4 text-muted-foreground" aria-hidden />
                Savings performance
              </CardTitle>
              <CardDescription>Contributions recorded in the selected dates, plus overall goal progress.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 lg:grid-cols-[1fr_1fr]">
              <div className="space-y-4">
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-border p-3">
                    <dt className="text-[11px] text-muted-foreground">Contributed in range</dt>
                    <dd className="tabular mt-1 text-lg font-semibold">{money(derived.contribNow.total)}</dd>
                  </div>
                  <div className="rounded-xl border border-border p-3">
                    <dt className="text-[11px] text-muted-foreground">Previous period</dt>
                    <dd className="tabular mt-1 text-lg font-semibold">{money(derived.contribPrev.total)}</dd>
                  </div>
                  <div className="rounded-xl border border-border p-3">
                    <dt className="text-[11px] text-muted-foreground">Change</dt>
                    <dd className={cn("tabular mt-1 text-lg font-semibold", savingsChange !== null && savingsChange < 0 && "text-destructive")}>
                      {savingsChange === null ? "—" : `${savingsChange > 0 ? "+" : ""}${savingsChange.toFixed(0)}%`}
                    </dd>
                  </div>
                </dl>
                <ChartFrame
                  title="Savings contributions by month"
                  summaryLabel={base}
                  empty={derived.savingsMonths.length === 0}
                  emptyTitle="No contributions in this range"
                  emptyDescription="Open a savings goal and add a contribution to see monthly saving trends here."
                  summary={derived.savingsMonths.map((row) => ({ label: row.fullLabel, value: money(row.minor) }))}
                >
                  <div className="h-[190px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={derived.savingsMonths} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickMargin={8} />
                        <YAxis width={56} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickFormatter={(value: number) => compact(value)} />
                        <Tooltip
                          cursor={{ fill: "var(--muted)", opacity: 0.45 }}
                          content={<ChartTooltip formatValue={(value) => formatters.formatMoney(value, base)} formatLabel={(label) => derived.savingsMonths.find((row) => row.label === label)?.fullLabel ?? String(label)} />}
                        />
                        <Bar dataKey="minor" name="Contributions" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={30} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </ChartFrame>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">
                    Goal progress · {money(derived.totalGoalSaved)} of {money(derived.totalGoalTarget)} ({derived.totalGoalTarget > 0 ? Math.round((derived.totalGoalSaved / derived.totalGoalTarget) * 100) : 0}%)
                  </p>
                  <Link href="/app/goals" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                    Goals <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
                {derived.goalRows.length === 0 ? (
                  <EmptyState
                    icon={PiggyBank}
                    title="No savings goals yet"
                    description="Create a goal and add contributions to track savings performance here over time."
                  />
                ) : (
                  <ul className="space-y-3">
                    {derived.goalRows.map((row) => (
                      <li key={row.goal.id} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="truncate font-medium">{row.goal.name}</span>
                          <span className="tabular shrink-0 text-xs text-muted-foreground">
                            {formatters.formatMoney(row.savedMinor, row.goal.currency)} / {formatters.formatMoney(row.targetMinor, row.goal.currency)} · {Math.round(row.barPercent)}%
                          </span>
                        </div>
                        <ProgressBar value={row.barPercent} tone={row.isComplete ? "success" : "default"} label={`${row.goal.name} progress`} />
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Savings rate for the range is {derived.current.savingsRate !== null ? `${Math.round(derived.current.savingsRate)}%` : "not available (no income)"}.
                  Goal progress uses the full contribution ledger as of today; totals convert foreign goal currencies with your manual rates.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Recurring expense analysis */}
          <Card className="gap-4">
            <CardHeader className="gap-1">
              <CardTitle className="flex items-center gap-2">
                <Repeat className="size-4 text-muted-foreground" aria-hidden />
                Recurring expense analysis
              </CardTitle>
              <CardDescription>Active expense schedules, converted to monthly and annual equivalents in {base}. Not affected by the date range.</CardDescription>
            </CardHeader>
            <CardContent>
              {derived.activeExpenseRules.length === 0 ? (
                <EmptyState
                  icon={Repeat}
                  title="No active recurring expenses"
                  description="Add bills or subscriptions in Recurring payments to see their monthly cost, yearly estimate, and category distribution here."
                  action={
                    <Button asChild size="sm" variant="outline">
                      <Link href="/app/recurring?new=1">Add recurring payment</Link>
                    </Button>
                  }
                />
              ) : (
                <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
                  <div className="space-y-4">
                    <dl className="grid grid-cols-3 gap-3">
                      <div className="rounded-xl border border-border p-3">
                        <dt className="text-[11px] text-muted-foreground">Per month</dt>
                        <dd className="tabular mt-1 text-lg font-semibold">{money(derived.recurringMonthly)}</dd>
                      </div>
                      <div className="rounded-xl border border-border p-3">
                        <dt className="text-[11px] text-muted-foreground">Per year</dt>
                        <dd className="tabular mt-1 text-lg font-semibold">{money(derived.recurringYearly)}</dd>
                      </div>
                      <div className="rounded-xl border border-border p-3">
                        <dt className="text-[11px] text-muted-foreground">Active schedules</dt>
                        <dd className="tabular mt-1 text-lg font-semibold">{derived.activeExpenseRules.length}</dd>
                      </div>
                    </dl>
                    {derived.recurringUnconverted > 0 ? (
                      <p className="text-[11px] text-[color-mix(in_oklch,var(--warning),black_25%)] dark:text-warning">
                        {derived.recurringUnconverted} active {derived.recurringUnconverted === 1 ? "schedule has" : "schedules have"} no manual exchange rate and are
                        excluded from these totals.
                      </p>
                    ) : null}
                    <ul className="divide-y divide-border/70 rounded-xl border border-border">
                      {derived.recurringItems.map(({ rule, monthlyMinor }) => (
                        <li key={rule.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                          <span className="min-w-0 truncate font-medium">{rule.name}</span>
                          <span className="tabular shrink-0 text-right text-xs">
                            {money(monthlyMinor ?? 0)}<span className="text-muted-foreground"> / mo</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      Largest recurring costs first. Monthly equivalents use average calendar lengths (365.25 days a year), so a weekly charge counts as
                      365.25 ÷ 7 ÷ 12 payments per month.
                    </p>
                  </div>

                  <ChartFrame
                    title="Recurring expenses by category"
                    summaryLabel={base}
                    empty={derived.recurringRows.length === 0}
                    emptyTitle="No convertible recurring expenses"
                    emptyDescription="Set a manual exchange rate to include foreign-currency schedules in this distribution."
                    summary={derived.recurringRows.map((row) => ({ label: row.name, value: `${money(row.minor)} per month` }))}
                  >
                    <div className="flex flex-col items-center gap-4 sm:flex-row">
                      <div className="h-[200px] w-full max-w-[220px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Tooltip content={<ChartTooltip formatValue={(value) => `${formatters.formatMoney(value, base)} / mo`} />} />
                            <Pie data={derived.recurringRows} dataKey="minor" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={2} stroke="var(--card)" strokeWidth={2}>
                              {derived.recurringRows.map((row, index) => (
                                <Cell key={row.name} fill={chartColor(index)} />
                              ))}
                            </Pie>
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <ul className="w-full flex-1 space-y-2">
                        {derived.recurringRows.map((row, index) => (
                          <li key={row.name} className="flex items-center justify-between gap-3 text-xs">
                            <span className="inline-flex min-w-0 items-center gap-2">
                              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: `var(--chart-${(index % 6) + 1})` }} aria-hidden />
                              <span className="truncate font-medium">{row.name}</span>
                              <span className="text-muted-foreground">({row.count})</span>
                            </span>
                            <span className="tabular shrink-0 font-medium">{money(row.minor)}<span className="font-normal text-muted-foreground"> / mo</span></span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </ChartFrame>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
