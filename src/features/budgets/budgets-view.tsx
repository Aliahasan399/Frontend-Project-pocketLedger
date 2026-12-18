"use client";

import { useId, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { startOfMonth } from "date-fns";
import { ChartPie, Lightbulb, LoaderCircle, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/hooks/use-app-data";
import { useFormatters } from "@/hooks/use-format";
import { useClearNewParam } from "@/hooks/use-clear-new-param";
import { createConversionContext } from "@/lib/calculations/currency";
import {
  buildBudgetRecommendations,
  calculateBudgetProgress,
  type BudgetProgress,
} from "@/lib/calculations/budgets";
import { CURRENCIES, type Budget, type BudgetPeriod, type CurrencyCode } from "@/types/domain";
import { parseAmountInput } from "@/lib/formatting/money";
import { toIsoDate } from "@/lib/formatting/date";
import { errorMessage } from "@/lib/errors";
import { createBudget, deleteBudget, updateBudget, type BudgetInput } from "@/lib/repositories/budgets";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  CategoryLabel,
  ConfirmDialog,
  EmptyState,
  FieldError,
  PageHeader,
  ProgressBar,
  StatusPill,
  type StatusTone,
} from "@/components/shared/atoms";

const STATUS_META: Record<BudgetProgress["status"], { label: string; tone: StatusTone; bar: "default" | "warning" | "danger" | "success" }> = {
  inactive: { label: "Not active yet", tone: "neutral", bar: "default" },
  "on-track": { label: "On track", tone: "success", bar: "success" },
  warning: { label: "Near limit", tone: "warning", bar: "warning" },
  exceeded: { label: "Over budget", tone: "danger", bar: "danger" },
};

const PERIOD_LABELS: Record<BudgetPeriod, string> = {
  monthly: "Monthly",
  weekly: "Weekly",
  custom: "Custom range",
};

function minorToInput(minor: number): string {
  if (!minor) return "";
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
}

export function BudgetsView() {
  const searchParams = useSearchParams();
  const key = searchParams.toString();
  return <BudgetsViewInner key={key} initialNew={searchParams.get("new") === "1"} />;
}

function BudgetsViewInner({ initialNew }: { initialNew: boolean }) {
  const data = useAppData();
  const formatters = useFormatters();
  const [now] = useState(() => new Date());

  const [editing, setEditing] = useState<{ open: boolean; budgetId: string | null }>({ open: initialNew, budgetId: null });
  const [deleteTarget, setDeleteTarget] = useState<Budget | null>(null);
  const clearNewParam = useClearNewParam();

  const context = useMemo(
    () => createConversionContext(data?.exchangeRates ?? [], data?.preferences.baseCurrency ?? "BDT"),
    [data],
  );
  const categoriesById = useMemo(() => new Map((data?.categories ?? []).map((category) => [category.id, category])), [data]);

  const derived = useMemo(() => {
    if (!data) return null;
    const rows = data.budgets
      .map((budget) => calculateBudgetProgress(budget, data.transactions, now, context.convert))
      .sort((a, b) => {
        const weight = { exceeded: 0, warning: 1, "on-track": 2, inactive: 3 } as const;
        return weight[a.status] - weight[b.status] || (b.percentUsed ?? 0) - (a.percentUsed ?? 0);
      });
    const activeRows = rows.filter((row) => row.window !== null);
    const totalLimit = activeRows.reduce((sum, row) => sum + (context.toBase(row.budget.amountMinor, row.budget.currency) ?? 0), 0);
    const totalSpent = activeRows.reduce((sum, row) => sum + (context.toBase(row.spentMinor, row.budget.currency) ?? 0), 0);
    const recommendations = buildBudgetRecommendations(data.budgets, data.transactions, now, context.convert);
    return { rows, totalLimit, totalSpent, recommendations, warningCount: rows.filter((row) => row.status === "warning").length, exceededCount: rows.filter((row) => row.status === "exceeded").length };
  }, [data, now, context]);

  if (!data || !derived) return null;

  const base = data.preferences.baseCurrency;
  const editingBudget = editing.budgetId ? (data.budgets.find((budget) => budget.id === editing.budgetId) ?? null) : null;
  const percent = derived.totalLimit > 0 ? (derived.totalSpent / derived.totalLimit) * 100 : 0;

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteBudget(deleteTarget.id);
      toast.success(`Budget “${deleteTarget.name}” deleted`, { description: "Transactions were not changed." });
      setDeleteTarget(null);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Budgets"
        description="Set monthly, weekly, or custom spending limits. Only expenses in the matching category count — refunds reduce spending, and income and transfers are ignored."
      >
        <Button onClick={() => setEditing({ open: true, budgetId: null })}>
          <Plus className="size-4" aria-hidden />
          Create budget
        </Button>
      </PageHeader>

      {data.budgets.length === 0 ? (
        <Card className="py-2">
          <CardContent className="pt-6">
            <EmptyState
              icon={ChartPie}
              title="No budgets yet"
              description="Budgets turn spending into clear limits. Create one for a category such as Groceries or Food & Dining, or set an overall monthly cap across every expense category."
              action={
                <Button onClick={() => setEditing({ open: true, budgetId: null })}>
                  <Plus className="size-4" aria-hidden />
                  Create your first budget
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Summary */}
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="gap-0 py-0 sm:col-span-2">
              <div className="space-y-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Combined budget usage · active periods</p>
                    <p className="tabular mt-1 text-[26px] leading-tight font-semibold tracking-tight">
                      {formatters.formatMoney(derived.totalSpent, base)}
                      <span className="text-base font-normal text-muted-foreground"> of {formatters.formatMoney(derived.totalLimit, base)}</span>
                    </p>
                  </div>
                  <StatusPill tone={derived.exceededCount > 0 ? "danger" : derived.warningCount > 0 ? "warning" : "success"}>
                    {derived.exceededCount > 0
                      ? `${derived.exceededCount} over budget`
                      : derived.warningCount > 0
                        ? `${derived.warningCount} near limit`
                        : "All within limits"}
                  </StatusPill>
                </div>
                <ProgressBar
                  value={percent}
                  tone={percent > 100 ? "danger" : percent >= 80 ? "warning" : "default"}
                  label="Combined budget usage"
                />
                <p className="text-xs text-muted-foreground">
                  Sum of each active budget converted to {base} using your manual rates. Percentages can overlap when an overall budget
                  sits beside category budgets — each budget is tracked independently.
                </p>
              </div>
            </Card>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-1">
              <Card className="gap-0 py-0">
                <div className="p-4">
                  <p className="text-xs text-muted-foreground">Near limit ({data.preferences.budgetWarningThreshold}%+)</p>
                  <p className="tabular mt-1 text-2xl font-semibold">{derived.warningCount}</p>
                </div>
              </Card>
              <Card className="gap-0 py-0">
                <div className="p-4">
                  <p className="text-xs text-muted-foreground">Over budget</p>
                  <p className="tabular mt-1 text-2xl font-semibold">{derived.exceededCount}</p>
                </div>
              </Card>
            </div>
          </div>

          {derived.recommendations.length > 0 ? (
            <section className="space-y-2.5">
              <h2 className="flex items-center gap-2 text-sm font-medium">
                <Lightbulb className="size-4 text-primary" aria-hidden />
                Suggestions from your history
              </h2>
              <div className="grid gap-3 md:grid-cols-2">
                {derived.recommendations.map((recommendation) => (
                  <div key={recommendation.budgetId + recommendation.title} className="rounded-xl border border-border bg-card p-4">
                    <p className="text-sm font-medium">{recommendation.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{recommendation.detail}</p>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Suggestions compare real spending between the current and previous window for the same budget. They are observations, not
                guarantees of savings.
              </p>
            </section>
          ) : null}

          {/* Budget cards */}
          <div className="grid gap-4 md:grid-cols-2">
            {derived.rows.map((progress) => {
              const { budget } = progress;
              const category = budget.categoryId ? categoriesById.get(budget.categoryId) : undefined;
              const meta = STATUS_META[progress.status];
              return (
                <Card key={budget.id} className="gap-0 py-0">
                  <div className="space-y-3.5 p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <p className="truncate text-base font-medium">{budget.name}</p>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          {budget.categoryId ? (
                            category ? (
                              <CategoryLabel name={category.name} color={category.color} icon={category.icon} className="text-xs" />
                            ) : (
                              <span>Deleted category</span>
                            )
                          ) : (
                            <span className="font-medium text-foreground">Overall spending limit</span>
                          )}
                          <span aria-hidden>·</span>
                          <span>{PERIOD_LABELS[budget.period]}</span>
                          {progress.window ? (
                            <>
                              <span aria-hidden>·</span>
                              <span>{progress.window.label}</span>
                            </>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${budget.name}`}>
                              <MoreHorizontal className="size-4" aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-40">
                            <DropdownMenuItem onSelect={() => setEditing({ open: true, budgetId: budget.id })}>
                              <Pencil className="size-4" aria-hidden />
                              Edit budget
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeleteTarget(budget)}>
                              <Trash2 className="size-4" aria-hidden />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>

                    <div className="flex items-end justify-between gap-3">
                      <div>
                        <p className="tabular text-2xl leading-tight font-semibold tracking-tight">
                          {formatters.formatMoney(progress.spentMinor, budget.currency)}
                          <span className="text-sm font-normal text-muted-foreground"> of {formatters.formatMoney(budget.amountMinor, budget.currency)}</span>
                        </p>
                        <p className="tabular mt-0.5 text-xs text-muted-foreground">
                          {progress.percentUsed === null
                            ? "Limit is zero"
                            : progress.remainingMinor >= 0
                              ? `${formatters.formatMoney(progress.remainingMinor, budget.currency)} remaining`
                              : `${formatters.formatMoney(Math.abs(progress.remainingMinor), budget.currency)} over the limit`}
                        </p>
                      </div>
                      <p data-testid="budget-percent" className={cn("tabular text-2xl leading-none font-semibold", progress.status === "exceeded" && "text-destructive", progress.status === "warning" && "text-[color-mix(in_oklch,var(--warning),black_25%)] dark:text-warning")}>
                        {progress.percentUsed === null ? "—" : `${Math.round(progress.percentUsed)}%`}
                      </p>
                    </div>

                    {progress.hasSpending ? (
                      <ProgressBar value={progress.percentUsed ?? 0} tone={meta.bar} label={`${budget.name} usage`} />
                    ) : (
                      <div className="space-y-1">
                        <div className="h-2 w-full rounded-full bg-muted" aria-hidden />
                        <p className="text-[11px] text-muted-foreground">No spending in this period yet, so there is no progress to report.</p>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>
                        {progress.transactionCount} {progress.transactionCount === 1 ? "transaction" : "transactions"} counted · warns at {budget.warningThreshold}%
                      </span>
                      {progress.unconvertedCount > 0 ? (
                        <span className="text-[color-mix(in_oklch,var(--warning),black_25%)] dark:text-warning">
                          {progress.unconvertedCount} foreign {progress.unconvertedCount === 1 ? "transaction" : "transactions"} could not be converted
                        </span>
                      ) : null}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          <p className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">How limits are calculated:</span> budget usage = (eligible expenses − refunds in the budget’s category and
            date window) ÷ limit × 100. Monthly budgets use calendar months; weekly budgets use 7-day blocks anchored on the start date; custom budgets cover
            their exact dates. Income and transfers never count toward a budget.
          </p>
        </>
      )}

      <BudgetFormDialog
        key={editing.open ? (editing.budgetId ?? "new") : "closed"}
        open={editing.open}
        budget={editingBudget}
        onClose={() => {
          setEditing({ open: false, budgetId: null });
          clearNewParam();
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Delete “${deleteTarget?.name ?? "budget"}”?`}
        description="The budget and its limits are removed. Your transactions stay exactly as they are."
        confirmLabel="Delete budget"
        destructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}

function BudgetFormDialog({
  open,
  budget,
  onClose,
}: {
  open: boolean;
  budget: Budget | null;
  onClose: () => void;
}) {
  const data = useAppData();
  const formatters = useFormatters();
  const idPrefix = useId();
  const isEdit = Boolean(budget);
  const base = data?.preferences.baseCurrency ?? "BDT";
  const expenseCategories = useMemo(() => (data?.categories ?? []).filter((category) => category.type === "expense"), [data]);

  const [name, setName] = useState(budget?.name ?? "");
  const [amount, setAmount] = useState(minorToInput(budget?.amountMinor ?? 0));
  const [currency, setCurrency] = useState<CurrencyCode>(budget?.currency ?? base);
  const [categoryId, setCategoryId] = useState<string>(budget?.categoryId ?? "overall");
  const [period, setPeriod] = useState<BudgetPeriod>(budget?.period ?? "monthly");
  const [startDate, setStartDate] = useState(budget?.startDate ?? toIsoDate(startOfMonth(new Date())));
  const [endDate, setEndDate] = useState(budget?.endDate ?? toIsoDate(new Date()));
  const [threshold, setThreshold] = useState(String(budget?.warningThreshold ?? data?.preferences.budgetWarningThreshold ?? 80));
  const [errors, setErrors] = useState<{ name?: string; amount?: string; threshold?: string; endDate?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  const selectCategory = (value: string) => {
    setCategoryId(value);
    if (!name.trim() || (budget && name === budget.name)) {
      const category = expenseCategories.find((item) => item.id === value);
      setName(value === "overall" ? (isEdit ? name : "Overall monthly spending") : (category?.name ?? name));
    }
  };

  const submit = async () => {
    setErrors({});
    const next: typeof errors = {};
    if (!name.trim()) next.name = "Give the budget a name";
    const amountMinor = parseAmountInput(amount);
    if (amountMinor === null || amountMinor <= 0) next.amount = "Enter a limit greater than zero";
    const thresholdNumber = Number(threshold);
    if (!Number.isFinite(thresholdNumber) || thresholdNumber < 1 || thresholdNumber > 200) next.threshold = "Use a number between 1 and 200";
    if (period === "custom" && (!endDate || endDate < startDate)) next.endDate = "End date must be on or after the start date";
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }
    setSaving(true);
    try {
      const input: BudgetInput = {
        name: name.trim(),
        amountMinor: amountMinor as number,
        currency,
        categoryId: categoryId === "overall" ? null : categoryId,
        period,
        startDate,
        endDate: period === "custom" ? endDate : null,
        warningThreshold: thresholdNumber,
      };
      if (isEdit && budget) {
        await updateBudget(budget.id, input);
        toast.success("Budget updated");
      } else {
        await createBudget(input);
        toast.success("Budget created", { description: `${input.name} · ${formatters.formatMoney(input.amountMinor, currency)}` });
      }
      onClose();
    } catch (error) {
      setErrors({ form: errorMessage(error) });
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto p-5 sm:max-w-lg sm:p-6">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-lg">{isEdit ? "Edit budget" : "Create budget"}</DialogTitle>
          <DialogDescription>
            Choose what to track, how much you plan to spend, and how often the limit resets.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-category`}>What should this budget track?</Label>
            <Select value={categoryId} onValueChange={selectCategory}>
              <SelectTrigger id={`${idPrefix}-category`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="overall">Overall spending (all expense categories)</SelectItem>
                {expenseCategories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-name`}>Budget name</Label>
            <Input id={`${idPrefix}-name`} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Groceries" aria-invalid={Boolean(errors.name)} autoComplete="off" />
            <FieldError message={errors.name} />
          </div>

          <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-amount`}>Spending limit</Label>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">{formatters.symbol(currency)}</span>
                <Input
                  id={`${idPrefix}-amount`}
                  inputMode="decimal"
                  className="tabular pl-9"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0"
                  aria-invalid={Boolean(errors.amount)}
                  autoComplete="off"
                />
              </div>
              <FieldError message={errors.amount} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-currency`}>Currency</Label>
              <Select value={currency} onValueChange={(value) => setCurrency(value as CurrencyCode)}>
                <SelectTrigger id={`${idPrefix}-currency`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((code) => (
                    <SelectItem key={code} value={code}>
                      {code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-period`}>Period</Label>
              <Select value={period} onValueChange={(value) => setPeriod(value as BudgetPeriod)}>
                <SelectTrigger id={`${idPrefix}-period`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="monthly">Monthly (calendar month)</SelectItem>
                  <SelectItem value="weekly">Weekly (7-day blocks)</SelectItem>
                  <SelectItem value="custom">Custom date range</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-threshold`}>Warn me at (% used)</Label>
              <Input
                id={`${idPrefix}-threshold`}
                type="number"
                min={1}
                max={200}
                value={threshold}
                onChange={(event) => setThreshold(event.target.value)}
                aria-invalid={Boolean(errors.threshold)}
              />
              <FieldError message={errors.threshold} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-start`}>{period === "weekly" ? "First day of the first week" : "Starts on"}</Label>
              <Input id={`${idPrefix}-start`} type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
              <p className="text-[11px] text-muted-foreground">
                {period === "monthly"
                  ? "Monthly budgets follow the calendar month that contains this date and every month after it."
                  : period === "weekly"
                    ? "Weekly budgets repeat every 7 days from this date."
                    : "Only spending between these two dates counts."}
              </p>
            </div>
            {period === "custom" ? (
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-end`}>Ends on</Label>
                <Input id={`${idPrefix}-end`} type="date" value={endDate} min={startDate} onChange={(event) => setEndDate(event.target.value)} aria-invalid={Boolean(errors.endDate)} />
                <FieldError message={errors.endDate} />
              </div>
            ) : (
              <div className="hidden sm:block" aria-hidden />
            )}
          </div>

          {errors.form ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {errors.form}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
              {isEdit ? "Save changes" : "Create budget"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
