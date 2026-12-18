"use client";

import { useId, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Calculator,
  Check,
  LoaderCircle,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/hooks/use-app-data";
import { useFormatters } from "@/hooks/use-format";
import { createConversionContext } from "@/lib/calculations/currency";
import {
  classifyDueDate,
  describeFrequency,
  getUpcomingPayments,
  monthlyEquivalentMinor,
  yearlyEquivalentMinor,
  type UpcomingStatus,
} from "@/lib/calculations/recurring";
import { RECURRING_FREQUENCIES, type Account, type Category, type CurrencyCode, type PaymentType, type RecurringFrequency, type RecurringPayment, type RecurringStatus } from "@/types/domain";
import { parseAmountInput } from "@/lib/formatting/money";
import { todayIso } from "@/lib/formatting/date";
import { errorMessage } from "@/lib/errors";
import {
  createRecurringPayment,
  deleteRecurringPayment,
  recordRecurringPayment,
  setRecurringStatus,
  updateRecurringPayment,
  type RecurringInput,
} from "@/lib/repositories/recurring";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  CategoryLabel,
  ConfirmDialog,
  EmptyState,
  FieldError,
  Money,
  PageHeader,
  StatusPill,
  type StatusTone,
} from "@/components/shared/atoms";

const FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  weekly: "Weekly",
  biweekly: "Every 2 weeks",
  monthly: "Monthly",
  bimonthly: "Every 2 months",
  quarterly: "Quarterly",
  yearly: "Yearly",
  custom: "Custom interval (days)",
};

const DUE_TONE: Record<UpcomingStatus, StatusTone> = {
  overdue: "danger",
  "due-today": "warning",
  "due-soon": "info",
  upcoming: "neutral",
};

function dueLabel(rule: RecurringPayment, today: string): { label: string; tone: StatusTone } {
  const { daysUntil, status } = classifyDueDate(rule.nextDueDate, today, rule.reminderDaysBefore);
  if (rule.status === "paused") return { label: "Paused", tone: "neutral" };
  if (rule.status === "cancelled") return { label: "Cancelled", tone: "neutral" };
  if (status === "overdue") return { label: `Overdue · ${Math.abs(daysUntil)}d`, tone: "danger" };
  if (status === "due-today") return { label: "Due today", tone: "warning" };
  if (status === "due-soon") return { label: `Due in ${daysUntil}d`, tone: "info" };
  return { label: `In ${daysUntil} days`, tone: "neutral" };
}

function minorToInput(minor: number): string {
  if (!minor) return "";
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
}

export function RecurringView() {
  const searchParams = useSearchParams();
  const key = searchParams.toString();
  return <RecurringViewInner key={key} initialNew={searchParams.get("new") === "1"} initialFocus={searchParams.get("focus")} />;
}

function RecurringViewInner({ initialNew, initialFocus }: { initialNew: boolean; initialFocus: string | null }) {
  const data = useAppData();
  const formatters = useFormatters();
  const [now] = useState(() => new Date());
  const today = todayIso();

  const [statusFilter, setStatusFilter] = useState<"all" | RecurringStatus>("all");
  const [editing, setEditing] = useState<{ open: boolean; ruleId: string | null }>({ open: initialNew, ruleId: null });
  const [deleteTarget, setDeleteTarget] = useState<RecurringPayment | null>(null);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(initialFocus);
  const [cancelledSubs, setCancelledSubs] = useState<Set<string>>(new Set());

  const context = useMemo(
    () => createConversionContext(data?.exchangeRates ?? [], data?.preferences.baseCurrency ?? "BDT"),
    [data],
  );
  const categoriesById = useMemo(() => new Map((data?.categories ?? []).map((category) => [category.id, category])), [data]);
  const accountsById = useMemo(() => new Map((data?.accounts ?? []).map((account) => [account.id, account])), [data]);

  const derived = useMemo(() => {
    if (!data) return null;
    const rules = [...data.recurringPayments].sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
    let expenseMonthly = 0;
    let expenseYearly = 0;
    let incomeMonthly = 0;
    let incomeYearly = 0;
    let unconverted = 0;
    for (const rule of rules) {
      if (rule.status !== "active") continue;
      const monthlyEq = context.toBase(monthlyEquivalentMinor(rule.amountMinor, rule.frequency, rule.interval), rule.currency);
      const yearlyEq = context.toBase(yearlyEquivalentMinor(rule.amountMinor, rule.frequency, rule.interval), rule.currency);
      if (monthlyEq === null || yearlyEq === null) {
        unconverted += 1;
        continue;
      }
      if (rule.type === "income") {
        incomeMonthly += monthlyEq;
        incomeYearly += yearlyEq;
      } else {
        expenseMonthly += monthlyEq;
        expenseYearly += yearlyEq;
      }
    }
    const upcoming = getUpcomingPayments(rules, today, 7);
    const subscriptions = rules.filter((rule) => rule.status === "active" && rule.type === "expense" && (rule.categoryId === "cat-subscriptions" || /subscription|plan|premium|netflix|spotify|cloud/i.test(rule.name)));
    const dueCounts = { overdue: upcoming.filter((row) => row.status === "overdue").length, today: upcoming.filter((row) => row.status === "due-today").length };
    return { rules, expenseMonthly, expenseYearly, incomeMonthly, incomeYearly, unconverted, upcoming, subscriptions, dueCounts };
  }, [data, context, today]);

  if (!data || !derived) return null;

  const base = data.preferences.baseCurrency;
  const editingRule = editing.ruleId ? (data.recurringPayments.find((rule) => rule.id === editing.ruleId) ?? null) : null;
  const visibleRules = derived.rules.filter((rule) => statusFilter === "all" || rule.status === statusFilter);
  const activeCount = derived.rules.filter((rule) => rule.status === "active").length;

  const updateStatus = async (rule: RecurringPayment, status: RecurringStatus) => {
    try {
      await setRecurringStatus(rule.id, status);
      const messages: Record<RecurringStatus, string> = {
        active: `${rule.name} resumed`,
        paused: `${rule.name} paused`,
        cancelled: `${rule.name} cancelled`,
      };
      toast.success(messages[status], {
        description: status === "active" ? "The next due date was recalculated from today." : "Nothing is recorded automatically, so no transactions were changed.",
      });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const record = async (rule: RecurringPayment) => {
    setRecordingId(rule.id);
    try {
      const { transaction, rule: next } = await recordRecurringPayment(rule.id);
      toast.success(`${rule.name} recorded`, {
        description: `${formatters.formatMoney(transaction.amountMinor, transaction.currency)} posted on ${formatters.formatDate(transaction.date)}.${
          next.status === "cancelled" ? " The schedule has now finished." : ` Next due ${formatters.formatDate(next.nextDueDate)}.`
        }`,
      });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setRecordingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteRecurringPayment(deleteTarget.id);
      toast.success(`“${deleteTarget.name}” deleted`, { description: "Recorded transactions stay in your ledger without the schedule link." });
      setDeleteTarget(null);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const subscriptionSavingsMonthly = derived.subscriptions.reduce((sum, rule) => {
    if (!cancelledSubs.has(rule.id)) return sum;
    return sum + (context.toBase(monthlyEquivalentMinor(rule.amountMinor, rule.frequency, rule.interval), rule.currency) ?? 0);
  }, 0);
  const subscriptionSavingsYearly = derived.subscriptions.reduce((sum, rule) => {
    if (!cancelledSubs.has(rule.id)) return sum;
    return sum + (context.toBase(yearlyEquivalentMinor(rule.amountMinor, rule.frequency, rule.interval), rule.currency) ?? 0);
  }, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Recurring payments"
        description="Bills, subscriptions, and expected income on a schedule. PocketLedger calculates when things are due and waits for you to record each payment — it never creates transactions behind your back."
      >
        <Button onClick={() => setEditing({ open: true, ruleId: null })}>
          <Plus className="size-4" aria-hidden />
          Add recurring payment
        </Button>
      </PageHeader>

      {data.recurringPayments.length === 0 ? (
        <Card className="py-2">
          <CardContent className="pt-6">
            <EmptyState
              icon={Repeat}
              title="No recurring payments yet"
              description="Add rent, internet, streaming subscriptions, or a regular salary to see when money is due, what it costs per month and per year, and which renewals are coming up."
              action={
                <Button onClick={() => setEditing({ open: true, ruleId: null })}>
                  <Plus className="size-4" aria-hidden />
                  Add your first schedule
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Summary */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="gap-0 bg-primary py-0 text-primary-foreground ring-primary">
              <div className="space-y-1 p-4 sm:p-5">
                <p className="text-xs font-medium tracking-wide text-primary-foreground/70 uppercase">Recurring expenses / month</p>
                <p className="tabular text-[26px] leading-tight font-semibold tracking-tight">{formatters.formatMoney(derived.expenseMonthly, base)}</p>
                <p className="text-xs text-primary-foreground/75">Equivalent monthly cost of active expense schedules</p>
              </div>
            </Card>
            <Card className="gap-0 py-0">
              <div className="space-y-1 p-4 sm:p-5">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Recurring expenses / year</p>
                <p className="tabular text-[26px] leading-tight font-semibold tracking-tight">{formatters.formatMoney(derived.expenseYearly, base)}</p>
                <p className="text-xs text-muted-foreground">Annualised from each schedule’s real frequency</p>
              </div>
            </Card>
            <Card className="gap-0 py-0">
              <div className="space-y-1 p-4 sm:p-5">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Expected income / month</p>
                <p className="tabular text-[26px] leading-tight font-semibold tracking-tight text-success">{formatters.formatMoney(derived.incomeMonthly, base)}</p>
                <p className="text-xs text-muted-foreground">{activeCount} active {activeCount === 1 ? "schedule" : "schedules"} in total</p>
              </div>
            </Card>
            <Card className="gap-0 py-0">
              <div className="space-y-1 p-4 sm:p-5">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Due in the next 7 days</p>
                <p className="tabular text-[26px] leading-tight font-semibold tracking-tight">{derived.upcoming.length}</p>
                <p className="text-xs text-muted-foreground">
                  {derived.dueCounts.overdue > 0 ? `${derived.dueCounts.overdue} overdue · ` : ""}
                  {derived.dueCounts.today > 0 ? `${derived.dueCounts.today} due today · ` : ""}
                  includes expected income
                </p>
              </div>
            </Card>
          </div>

          {derived.unconverted > 0 ? (
            <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-2.5 text-xs text-muted-foreground">
              {derived.unconverted} active {derived.unconverted === 1 ? "schedule is" : "schedules are"} in a currency with no manual rate, so those amounts are
              not included in the equivalent totals above.
            </p>
          ) : null}

          {derived.upcoming.length > 0 ? (
            <div className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {derived.upcoming.map((row) => (
                <div key={row.rule.id} className="flex shrink-0 items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs">
                  <span className={cn("size-1.5 rounded-full", row.status === "overdue" ? "bg-destructive" : row.status === "due-today" ? "bg-warning" : "bg-info")} aria-hidden />
                  <span className="font-medium">{row.rule.name}</span>
                  <span className="text-muted-foreground">
                    {row.status === "overdue" ? "overdue" : row.status === "due-today" ? "due today" : `in ${row.daysUntil}d`} · {formatters.formatShortDate(row.dueDate)}
                  </span>
                  <Money amountMinor={row.rule.amountMinor} currency={row.rule.currency} className="font-medium" />
                </div>
              ))}
            </div>
          ) : null}

          {/* Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="Filter by status" className="flex rounded-lg bg-muted p-0.5">
              {(["all", "active", "paused", "cancelled"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={statusFilter === status}
                  onClick={() => setStatusFilter(status)}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    statusFilter === status ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {status}
                  {status !== "all" ? (
                    <span className="tabular ml-1 text-muted-foreground">{derived.rules.filter((rule) => rule.status === status).length}</span>
                  ) : null}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">Amounts in each schedule’s own currency.</p>
          </div>

          {/* List */}
          {visibleRules.length === 0 ? (
            <Card className="py-2">
              <CardContent className="pt-6">
                <EmptyState icon={Repeat} title={`No ${statusFilter} schedules`} description="Switch the filter above to see your other recurring payments." />
              </CardContent>
            </Card>
          ) : (
            <Card className="gap-0 overflow-hidden py-0">
              <ul className="divide-y divide-border/70">
                {visibleRules.map((rule) => {
                  const category = rule.categoryId ? categoriesById.get(rule.categoryId) : undefined;
                  const account = accountsById.get(rule.accountId);
                  const due = dueLabel(rule, today);
                  const isIncome = rule.type === "income";
                  const isMonthly = rule.frequency === "monthly";
                  return (
                    <li
                      key={rule.id}
                      className={cn("flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-center sm:gap-4", focusId === rule.id && "bg-primary/[0.035]", rule.status !== "active" && "opacity-80")}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <span
                          className={cn(
                            "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg",
                            isIncome ? "bg-success/10 text-success" : "bg-muted text-muted-foreground",
                          )}
                        >
                          {isIncome ? <ArrowUpRight className="size-4" aria-hidden /> : <Repeat className="size-4" aria-hidden />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <p className="truncate text-sm font-medium">{rule.name}</p>
                            {rule.status === "paused" ? <StatusPill>Paused</StatusPill> : null}
                            {rule.status === "cancelled" ? <StatusPill>Cancelled</StatusPill> : null}
                            {isIncome ? <StatusPill tone="success">Income</StatusPill> : null}
                          </div>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                            {category ? <CategoryLabel name={category.name} color={category.color} icon={category.icon} className="text-xs" /> : <span>{isIncome ? "Uncategorized income" : "Uncategorized"}</span>}
                            <span aria-hidden>·</span>
                            <span>{describeFrequency(rule.frequency, rule.interval)}</span>
                            <span aria-hidden>·</span>
                            <span className="truncate">{account?.name ?? "Unknown account"}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col gap-1 pl-12 sm:w-40 sm:pl-0">
                        <span className="tabular text-sm font-semibold">
                          <Money amountMinor={rule.amountMinor} currency={rule.currency} />
                          <span className="ml-1 text-[11px] font-normal text-muted-foreground">{rule.currency}</span>
                        </span>
                        {!isMonthly && rule.status === "active" ? (
                          <span className="tabular text-[11px] text-muted-foreground">
                            ≈ {formatters.formatMoney(context.toBase(monthlyEquivalentMinor(rule.amountMinor, rule.frequency, rule.interval), rule.currency) ?? 0, base)}/mo
                          </span>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">{isMonthly ? "per month" : "annual schedule"}</span>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-col gap-1 pl-12 sm:w-36 sm:pl-0">
                        <StatusPill tone={rule.status === "active" ? due.tone : "neutral"}>{due.label}</StatusPill>
                        <span className="text-[11px] text-muted-foreground">
                          {rule.status === "active" ? `Next: ${formatters.formatDate(rule.nextDueDate)}` : rule.endDate ? `Ends ${formatters.formatDate(rule.endDate)}` : "No payments recorded while inactive"}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 pl-12 sm:pl-0">
                        {rule.status !== "cancelled" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant={rule.status === "active" ? "outline" : "ghost"}
                            disabled={recordingId === rule.id || rule.status === "paused"}
                            onClick={() => void record(rule)}
                            title={rule.status === "paused" ? "Resume the schedule before recording" : undefined}
                          >
                            {recordingId === rule.id ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Check className="size-3.5" aria-hidden />}
                            {isIncome ? "Record income" : "Record"}
                          </Button>
                        ) : null}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${rule.name}`}>
                              <MoreHorizontal className="size-4" aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuItem onSelect={() => setEditing({ open: true, ruleId: rule.id })}>
                              <Pencil className="size-4" aria-hidden />
                              Edit schedule
                            </DropdownMenuItem>
                            {rule.status === "active" ? (
                              <DropdownMenuItem onSelect={() => void updateStatus(rule, "paused")}>
                                <Pause className="size-4" aria-hidden />
                                Pause
                              </DropdownMenuItem>
                            ) : rule.status === "paused" ? (
                              <DropdownMenuItem onSelect={() => void updateStatus(rule, "active")}>
                                <Play className="size-4" aria-hidden />
                                Resume
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem onSelect={() => void updateStatus(rule, "active")}>
                                <Play className="size-4" aria-hidden />
                                Reactivate
                              </DropdownMenuItem>
                            )}
                            {rule.status !== "cancelled" ? (
                              <DropdownMenuItem onSelect={() => void updateStatus(rule, "cancelled")}>
                                <XCircle className="size-4" aria-hidden />
                                Cancel schedule
                              </DropdownMenuItem>
                            ) : null}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => { setFocusId(null); setDeleteTarget(rule); }}>
                              <Trash2 className="size-4" aria-hidden />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          {/* Subscription calculator */}
          {derived.subscriptions.length > 0 ? (
            <Card className="gap-0 py-0">
              <div className="grid gap-5 p-5 lg:grid-cols-[1fr_260px]">
                <div className="space-y-3">
                  <div className="space-y-1">
                    <h2 className="flex items-center gap-2 text-base font-medium">
                      <Calculator className="size-4 text-primary" aria-hidden />
                      Subscription cost calculator
                    </h2>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Tick subscriptions to see what cancelling them <span className="font-medium text-foreground">would</span> free up. This is a planning
                      estimate only — nothing is cancelled and no schedule is changed.
                    </p>
                  </div>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {derived.subscriptions.map((rule) => {
                      const checked = cancelledSubs.has(rule.id);
                      return (
                        <li key={rule.id}>
                          <label className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors", checked ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50")}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setCancelledSubs((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(rule.id)) next.delete(rule.id);
                                  else next.add(rule.id);
                                  return next;
                                })
                              }
                              className="size-4 accent-[var(--primary)]"
                            />
                            <span className="min-w-0 flex-1 truncate font-medium">{rule.name}</span>
                            <Money amountMinor={rule.amountMinor} currency={rule.currency} className="text-xs text-muted-foreground" />
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <div className="flex flex-col justify-center gap-3 rounded-xl bg-muted/50 p-4">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">If you cancelled the ticked items</p>
                  <div>
                    <p className="text-xs text-muted-foreground">You would free up about</p>
                    <p className="tabular text-2xl font-semibold tracking-tight">{formatters.formatMoney(subscriptionSavingsMonthly, base)}<span className="text-sm font-normal text-muted-foreground"> / month</span></p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">That is roughly</p>
                    <p className="tabular text-lg font-medium">{formatters.formatMoney(subscriptionSavingsYearly, base)}<span className="text-xs font-normal text-muted-foreground"> / year</span></p>
                  </div>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    Estimates use each subscription’s real billing frequency (weekly ×52.18/year, quarterly ×4/year, and so on) and convert currencies with your
                    manual rates.
                  </p>
                </div>
              </div>
            </Card>
          ) : null}

          <p className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
            <Bell className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              Reminders are in-app by default. When a schedule enters its reminder window, a notification appears in your notification center. Browser
              notifications are optional and only requested after you enable them in Settings → Notifications.
            </span>
          </p>
        </>
      )}

      <RecurringFormDialog
        key={editing.open ? (editing.ruleId ?? "new") : "closed"}
        open={editing.open}
        rule={editingRule}
        accounts={data.accounts}
        categories={data.categories}
        onClose={() => setEditing({ open: false, ruleId: null })}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Delete “${deleteTarget?.name ?? "schedule"}”?`}
        description="The schedule is removed and will stop appearing in upcoming payments and the calendar. Transactions already recorded from it stay in your ledger."
        confirmLabel="Delete schedule"
        destructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}

function RecurringFormDialog({
  open,
  rule,
  accounts,
  categories,
  onClose,
}: {
  open: boolean;
  rule: RecurringPayment | null;
  accounts: Account[];
  categories: Category[];
  onClose: () => void;
}) {
  const formatters = useFormatters();
  const idPrefix = useId();
  const isEdit = Boolean(rule);
  const selectableAccounts = accounts.filter((account) => !account.archived || account.id === rule?.accountId);

  const [type, setType] = useState<PaymentType>(rule?.type ?? "expense");
  const [name, setName] = useState(rule?.name ?? "");
  const [amount, setAmount] = useState(minorToInput(rule?.amountMinor ?? 0));
  const [accountId, setAccountId] = useState(rule?.accountId ?? selectableAccounts[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState(rule?.categoryId ?? "none");
  const [frequency, setFrequency] = useState<RecurringFrequency>(rule?.frequency ?? "monthly");
  const [interval, setIntervalValue] = useState(String(rule?.interval ?? 30));
  const [startDate, setStartDate] = useState(rule?.startDate ?? todayIso());
  const [endDate, setEndDate] = useState(rule?.endDate ?? "");
  const [reminderDays, setReminderDays] = useState(String(rule?.reminderDaysBefore ?? 3));
  const [notes, setNotes] = useState(rule?.notes ?? "");
  const [errors, setErrors] = useState<{ name?: string; amount?: string; interval?: string; startDate?: string; endDate?: string; reminder?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  const account = selectableAccounts.find((item) => item.id === accountId);
  const currency: CurrencyCode = account?.currency ?? rule?.currency ?? formatters.prefs.baseCurrency;
  const directionCategories = categories.filter((category) => (type === "income" ? category.type === "income" : category.type === "expense"));

  const submit = async () => {
    setErrors({});
    const next: typeof errors = {};
    if (!name.trim()) next.name = "Give this payment a name";
    const amountMinor = parseAmountInput(amount);
    if (amountMinor === null || amountMinor <= 0) next.amount = "Enter an amount greater than zero";
    if (!account) next.form = "Choose an account";
    const intervalNumber = Number(interval);
    if (frequency === "custom" && (!Number.isInteger(intervalNumber) || intervalNumber < 1 || intervalNumber > 365)) {
      next.interval = "Enter a whole number of days between 1 and 365";
    }
    if (!startDate) next.startDate = "Choose a start date";
    if (endDate && startDate && endDate < startDate) next.endDate = "End date must be on or after the start date";
    const reminderNumber = Number(reminderDays);
    if (!Number.isInteger(reminderNumber) || reminderNumber < 0 || reminderNumber > 30) next.reminder = "Use 0 to 30 days";
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }
    setSaving(true);
    try {
      const input: RecurringInput = {
        name: name.trim(),
        amountMinor: amountMinor as number,
        currency,
        type,
        categoryId: categoryId === "none" ? null : categoryId,
        accountId,
        frequency,
        interval: frequency === "custom" ? intervalNumber : 1,
        startDate,
        endDate: endDate || null,
        status: rule?.status ?? "active",
        reminderDaysBefore: reminderNumber,
        notes: notes.trim(),
      };
      if (isEdit && rule) {
        const updated = await updateRecurringPayment(rule.id, input);
        toast.success("Schedule updated", { description: `Next due ${formatters.formatDate(updated.nextDueDate)} · ${describeFrequency(updated.frequency, updated.interval)}` });
      } else {
        const created = await createRecurringPayment(input);
        toast.success("Recurring payment added", { description: `Next due ${formatters.formatDate(created.nextDueDate)} · ${describeFrequency(created.frequency, created.interval)}` });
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
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto p-5 sm:max-w-xl sm:p-6">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-lg">{isEdit ? "Edit recurring payment" : "Add recurring payment"}</DialogTitle>
          <DialogDescription>
            PocketLedger calculates the schedule and reminds you. You decide when a payment is actually recorded.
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
          <div role="radiogroup" aria-label="Payment direction" className="grid grid-cols-2 gap-1.5 rounded-xl bg-muted p-1">
            {(
              [
                { value: "expense" as const, label: "Money going out", icon: ArrowDownLeft },
                { value: "income" as const, label: "Money coming in", icon: ArrowUpRight },
              ] as const
            ).map((option) => {
              const Icon = option.icon;
              const active = type === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setType(option.value);
                    setCategoryId("none");
                  }}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-lg px-2 py-2 text-[13px] font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active ? "bg-card text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  {option.label}
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 sm:grid-cols-[1fr_170px]">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-name`}>Name</Label>
              <Input id={`${idPrefix}-name`} value={name} onChange={(event) => setName(event.target.value)} placeholder={type === "income" ? "e.g. Monthly salary" : "e.g. Netflix"} aria-invalid={Boolean(errors.name)} autoComplete="off" />
              <FieldError message={errors.name} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-amount`}>Amount ({currency})</Label>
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
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-account`}>Account</Label>
              <Select value={accountId} onValueChange={setAccountId}>
                <SelectTrigger id={`${idPrefix}-account`} className="w-full">
                  <SelectValue placeholder="Choose an account" />
                </SelectTrigger>
                <SelectContent>
                  {selectableAccounts.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                      {item.archived ? " (archived)" : ""} · {item.currency}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-category`}>Category</Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger id={`${idPrefix}-category`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Uncategorized</SelectItem>
                  {directionCategories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-frequency`}>Repeats</Label>
              <Select value={frequency} onValueChange={(value) => setFrequency(value as RecurringFrequency)}>
                <SelectTrigger id={`${idPrefix}-frequency`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RECURRING_FREQUENCIES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {FREQUENCY_LABELS[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {frequency === "custom" ? (
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-interval`}>Every how many days?</Label>
                <Input id={`${idPrefix}-interval`} type="number" min={1} max={365} value={interval} onChange={(event) => setIntervalValue(event.target.value)} aria-invalid={Boolean(errors.interval)} />
                <FieldError message={errors.interval} />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-reminder`}>Remind me (days before)</Label>
                <Input id={`${idPrefix}-reminder`} type="number" min={0} max={30} value={reminderDays} onChange={(event) => setReminderDays(event.target.value)} aria-invalid={Boolean(errors.reminder)} />
                <FieldError message={errors.reminder} />
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-start`}>{isEdit ? "Schedule anchor date" : "First payment date"}</Label>
              <Input id={`${idPrefix}-start`} type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} aria-invalid={Boolean(errors.startDate)} />
              <p className="text-[11px] text-muted-foreground">
                The next due date is the first occurrence on or after today. Later occurrences stay anchored to this date, so a 31st never drifts after February.
              </p>
              <FieldError message={errors.startDate} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-end`}>
                End date <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input id={`${idPrefix}-end`} type="date" value={endDate} min={startDate || undefined} onChange={(event) => setEndDate(event.target.value)} aria-invalid={Boolean(errors.endDate)} />
              <p className="text-[11px] text-muted-foreground">Leave empty for an open-ended schedule.</p>
              <FieldError message={errors.endDate} />
            </div>
          </div>

          {frequency === "custom" ? (
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-reminder-2`}>Remind me (days before)</Label>
              <Input id={`${idPrefix}-reminder-2`} type="number" min={0} max={30} value={reminderDays} onChange={(event) => setReminderDays(event.target.value)} aria-invalid={Boolean(errors.reminder)} className="sm:max-w-[170px]" />
              <FieldError message={errors.reminder} />
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-notes`}>
              Notes <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea id={`${idPrefix}-notes`} rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="e.g. Family plan shared with two people" />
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
              {isEdit ? "Save changes" : "Add schedule"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
