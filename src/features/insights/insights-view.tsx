"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import {
  ArrowRight,
  CalendarClock,
  CircleCheck,
  Info,
  Pencil,
  Plus,
  ReceiptText,
  ShieldAlert,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { useAppData } from "@/hooks/use-app-data";
import { useFormatters } from "@/hooks/use-format";
import { useUIStore } from "@/stores/ui-store";
import { PERIOD_LABELS, PERIOD_PRESETS, resolvePeriod, type PeriodPreset } from "@/lib/dates/periods";
import { buildInsights, buildMonthForecast, detectSpendingAnomalies } from "@/lib/insights/engine";
import { formatShortDate } from "@/lib/formatting/date";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, Money, PageHeader, StatusPill } from "@/components/shared/atoms";
import { InsightRow } from "@/features/dashboard/dashboard-view";

export function InsightsView() {
  const data = useAppData();
  const formatters = useFormatters();
  const [now] = useState(() => new Date());
  const period = useUIStore((state) => state.period);
  const customRange = useUIStore((state) => state.customRange);
  const setPeriod = useUIStore((state) => state.setPeriod);
  const openTransactionDialog = useUIStore((state) => state.openTransactionDialog);

  const range = useMemo(() => resolvePeriod(period, customRange ?? undefined, now), [period, customRange, now]);
  const insights = useMemo(() => (data ? buildInsights(data, range, now) : []), [data, range, now]);
  const forecast = useMemo(() => (data ? buildMonthForecast(data, now) : null), [data, now]);
  const anomalies = useMemo(() => (data ? detectSpendingAnomalies(data, now) : []), [data, now]);
  const categoriesById = useMemo(() => new Map((data?.categories ?? []).map((category) => [category.id, category])), [data]);

  if (!data || !forecast) return null;

  const base = data.preferences.baseCurrency;
  const money = (minor: number) => formatters.formatMoney(minor, base);
  const hasData = data.transactions.length > 0;
  const forecastScale = Math.max(1, forecast.projectedIncomeMinor, forecast.projectedExpensesMinor);
  const projectedIncomeRemaining = Math.max(0, forecast.projectedIncomeMinor - forecast.actualIncomeMinor);
  const projectedExpenseRemaining = Math.max(0, forecast.projectedExpensesMinor - forecast.actualExpensesMinor);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Insights"
        description="Explainable observations and a simple forecast derived from your ledger with deterministic rules. There is no AI model here: every statement shows the calculation behind it, and nothing is shown when the data is not there."
      >
        <Select value={period} onValueChange={(value) => setPeriod(value as PeriodPreset, value === "custom" ? (customRange ?? { start: range.start, end: range.end }) : null)}>
          <SelectTrigger className="w-[160px] bg-card" aria-label="Insight period">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PERIOD_PRESETS.map((preset) => (
              <SelectItem key={preset} value={preset}>
                {PERIOD_LABELS[preset]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PageHeader>

      {!hasData ? (
        <Card className="py-2">
          <CardContent className="pt-6">
            <EmptyState
              icon={Sparkles}
              title="Insights need data to observe"
              description="Once you have recorded transactions for this period and a comparable earlier period, PocketLedger will surface category changes, budget pressure, upcoming bills, savings trends, and unusual expenses — each with its arithmetic."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => openTransactionDialog({ defaults: { type: "expense" } })}>
                    <Plus className="size-4" aria-hidden />
                    Add transaction
                  </Button>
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
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            {/* Insights list */}
            <Card className="gap-4">
              <CardHeader className="gap-1">
                <CardTitle>Observations for {range.label.toLowerCase()}</CardTitle>
                <CardDescription>
                  {formatShortDate(range.start)} – {formatShortDate(range.end)}
                  {range.hasComparablePrevious ? ` · compared with ${formatShortDate(range.previous.start)} – ${formatShortDate(range.previous.end)}` : " · no comparable previous period"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {insights.length === 0 ? (
                  <EmptyState
                    icon={Sparkles}
                    title="Nothing notable in this period yet"
                    description="PocketLedger only creates an insight when the numbers support one — for example a category changing by at least 10% against a previous period, a budget crossing its warning threshold, or a savings goal nearing its target. Try a broader date range."
                  />
                ) : (
                  <div className="space-y-5">
                    {insights.map((insight) => (
                      <InsightRow key={insight.id} insight={insight} />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Forecast */}
            <Card className="gap-4">
              <CardHeader className="gap-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <CardTitle>Cash-flow forecast</CardTitle>
                    <CardDescription>{format(parseISO(forecast.monthStart), "MMMM yyyy")} · {forecast.remainingDays} {forecast.remainingDays === 1 ? "day" : "days"} remaining</CardDescription>
                  </div>
                  <StatusPill tone="info">Estimate</StatusPill>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-xl bg-primary p-4 text-primary-foreground">
                  <p className="text-xs text-primary-foreground/70">Projected net cash flow by {format(parseISO(forecast.monthEnd), "d MMM")}</p>
                  <p className="tabular mt-1 text-[26px] leading-tight font-semibold tracking-tight">
                    {formatters.formatMoney(forecast.projectedNetMinor, base, { signDisplay: "exceptZero" })}
                  </p>
                  <p className="mt-1 text-xs text-primary-foreground/75">
                    Projected income {money(forecast.projectedIncomeMinor)} − projected expenses {money(forecast.projectedExpensesMinor)}
                  </p>
                </div>

                <div className="space-y-3">
                  <ForecastBar
                    label="Income"
                    actualMinor={forecast.actualIncomeMinor}
                    remainingMinor={projectedIncomeRemaining}
                    scaleMinor={forecastScale}
                    actualLabel={`Actual ${money(forecast.actualIncomeMinor)}`}
                    remainingLabel={`Scheduled +${money(projectedIncomeRemaining)}`}
                    actualClass="bg-[var(--chart-1)]"
                    remainingClass="bg-[var(--chart-1)]/30"
                  />
                  <ForecastBar
                    label="Expenses"
                    actualMinor={forecast.actualExpensesMinor}
                    remainingMinor={projectedExpenseRemaining}
                    scaleMinor={forecastScale}
                    actualLabel={`Actual ${money(forecast.actualExpensesMinor)}`}
                    remainingLabel={`Remaining +${money(projectedExpenseRemaining)}`}
                    actualClass="bg-[var(--chart-4)]"
                    remainingClass="bg-[var(--chart-4)]/30"
                  />
                </div>

                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg border border-border px-2.5 py-2">
                    <dt className="text-muted-foreground">Scheduled bills left</dt>
                    <dd className="tabular mt-0.5 font-semibold">{money(forecast.scheduledExpensesMinor)}</dd>
                  </div>
                  <div className="rounded-lg border border-border px-2.5 py-2">
                    <dt className="text-muted-foreground">Scheduled income left</dt>
                    <dd className="tabular mt-0.5 font-semibold">{money(forecast.scheduledIncomeMinor)}</dd>
                  </div>
                  <div className="rounded-lg border border-border px-2.5 py-2">
                    <dt className="text-muted-foreground">Variable average / day</dt>
                    <dd className="tabular mt-0.5 font-semibold">{money(forecast.variableAverageDailyMinor)}</dd>
                  </div>
                  <div className="rounded-lg border border-border px-2.5 py-2">
                    <dt className="text-muted-foreground">Variable spend left</dt>
                    <dd className="tabular mt-0.5 font-semibold">{money(forecast.projectedVariableMinor)}</dd>
                  </div>
                </dl>

                <details className="group text-xs">
                  <summary className="inline cursor-pointer list-none font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                    Assumptions behind this projection
                  </summary>
                  <ul className="mt-2 space-y-1.5 rounded-lg bg-muted/60 p-3 leading-relaxed text-muted-foreground">
                    {forecast.assumptions.map((line) => (
                      <li key={line} className="flex gap-1.5">
                        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </details>
                <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
                  <CalendarClock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  This is an estimate for planning, not a guarantee or financial advice. Actual bills and spending will differ.
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Anomalies */}
          <Card className="gap-4">
            <CardHeader className="gap-1">
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="size-4 text-muted-foreground" aria-hidden />
                Unusual spending check
              </CardTitle>
              <CardDescription>
                Deterministic outlier detection over the last 30 days. An expense is flagged only when its category has at least six earlier expenses in the
                last 180 days and the amount is above both 2.5× the category median and median + 3 robust deviations (1.4826 × MAD).
              </CardDescription>
            </CardHeader>
            <CardContent>
              {anomalies.length === 0 ? (
                <EmptyState
                  icon={CircleCheck}
                  title="No unusual spending detected"
                  description="Nothing in the last 30 days stood out as a statistical outlier against its category’s recent history. If a category has fewer than six earlier expenses, it is not judged at all — too little history would create false alarms."
                />
              ) : (
                <ul className="divide-y divide-border/70">
                  {anomalies.map((anomaly) => {
                    const category = anomaly.transaction.categoryId ? categoriesById.get(anomaly.transaction.categoryId) : undefined;
                    return (
                      <li key={anomaly.transaction.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-warning/15 text-[color-mix(in_oklch,var(--warning),black_25%)] dark:text-warning">
                          <TriangleAlert className="size-4" aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <p className="text-sm font-medium">{anomaly.transaction.merchant || anomaly.transaction.description}</p>
                            <StatusPill tone="warning">{anomaly.ratio > 0 ? `${anomaly.ratio.toFixed(1)}× median` : "Outlier"}</StatusPill>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {anomaly.transaction.description} · {category?.name ?? "Uncategorized"} · {formatters.formatDate(anomaly.transaction.date)}
                          </p>
                          <p className="text-xs leading-relaxed text-muted-foreground">{anomaly.reason}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                          <Money amountMinor={anomaly.transaction.amountMinor} currency={anomaly.transaction.currency} className="text-sm font-semibold" />
                          <Button type="button" size="xs" variant="outline" onClick={() => openTransactionDialog({ transactionId: anomaly.transaction.id })}>
                            <Pencil className="size-3" aria-hidden />
                            Review transaction
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <p className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
            <ReceiptText className="size-3.5 shrink-0" aria-hidden />
            Every observation links back to the transactions, budgets, or goals behind it. Open an insight’s “How this was calculated” panel to see the formula
            and the figures used.
            <Link href={`/app/transactions?from=${range.start}&to=${range.end}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              Browse this period’s transactions <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </p>
        </>
      )}
    </div>
  );
}

function ForecastBar({
  label,
  actualMinor,
  remainingMinor,
  scaleMinor,
  actualLabel,
  remainingLabel,
  actualClass,
  remainingClass,
}: {
  label: string;
  actualMinor: number;
  remainingMinor: number;
  scaleMinor: number;
  actualLabel: string;
  remainingLabel: string;
  actualClass: string;
  remainingClass: string;
}) {
  const actualWidth = Math.max(0, Math.min(100, (actualMinor / scaleMinor) * 100));
  const remainingWidth = Math.max(0, Math.min(100 - actualWidth, (remainingMinor / scaleMinor) * 100));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium">{label}</span>
        <span className="tabular text-muted-foreground">
          {actualLabel} <span className="mx-1">·</span> {remainingLabel}
        </span>
      </div>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={`${label}: ${actualLabel}; ${remainingLabel}`}>
        <div className={cn("h-full", actualClass)} style={{ width: `${actualWidth}%` }} />
        <div className={cn("h-full", remainingClass)} style={{ width: `${remainingWidth}%` }} />
      </div>
    </div>
  );
}
