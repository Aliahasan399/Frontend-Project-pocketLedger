"use client";

import { useId, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  ChevronDown,
  HandCoins,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  Target,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/hooks/use-app-data";
import { useFormatters } from "@/hooks/use-format";
import { useClearNewParam } from "@/hooks/use-clear-new-param";
import { createConversionContext } from "@/lib/calculations/currency";
import { calculateGoalProgress, type GoalProgress } from "@/lib/calculations/goals";
import { CURRENCIES, type GoalStatus, type CurrencyCode, type SavingsContribution, type SavingsGoal } from "@/types/domain";
import { GOAL_PALETTE } from "@/constants/categories";
import { ICON_KEYS } from "@/lib/icons";
import { parseAmountInput } from "@/lib/formatting/money";
import { todayIso } from "@/lib/formatting/date";
import { errorMessage } from "@/lib/errors";
import {
  addContribution,
  createGoal,
  deleteContribution,
  deleteGoal,
  updateGoal,
  type GoalInput,
} from "@/lib/repositories/goals";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  ColorSwatchPicker,
  ConfirmDialog,
  EmptyState,
  FieldError,
  IconGlyph,
  IconPicker,
  PageHeader,
  ProgressBar,
  StatusPill,
} from "@/components/shared/atoms";

const GOAL_ICONS = ICON_KEYS.filter((key) =>
  [
    "shield",
    "laptop",
    "plane",
    "piggy-bank",
    "graduation-cap",
    "house",
    "gift",
    "heart-pulse",
    "briefcase",
    "receipt-text",
    "calendar-days",
    "coins",
    "book-open",
    "sparkles",
    "tag",
  ].includes(key),
);

function minorToInput(minor: number | null | undefined): string {
  if (!minor) return "";
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
}

export function GoalsView() {
  const searchParams = useSearchParams();
  const key = searchParams.toString();
  return <GoalsViewInner key={key} initialNew={searchParams.get("new") === "1"} initialFocus={searchParams.get("focus")} />;
}

function GoalsViewInner({ initialNew, initialFocus }: { initialNew: boolean; initialFocus: string | null }) {
  const data = useAppData();
  const formatters = useFormatters();
  const [now] = useState(() => new Date());

  const [goalDialog, setGoalDialog] = useState<{ open: boolean; goalId: string | null }>({ open: initialNew, goalId: null });
  const [contributeGoalId, setContributeGoalId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavingsGoal | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(initialFocus);
  const [focusId] = useState<string | null>(initialFocus);
  const clearNewParam = useClearNewParam();

  const context = useMemo(
    () => createConversionContext(data?.exchangeRates ?? [], data?.preferences.baseCurrency ?? "BDT"),
    [data],
  );

  const derived = useMemo(() => {
    if (!data) return null;
    const rows = data.savingsGoals
      .map((goal) => calculateGoalProgress(goal, data.savingsContributions, now))
      .sort((a, b) => {
        const rank = (row: GoalProgress) => (row.goal.status === "archived" ? 3 : row.effectiveStatus === "completed" ? 2 : 1);
        return rank(a) - rank(b) || b.progressPercent - a.progressPercent;
      });
    let totalSaved = 0;
    let totalTarget = 0;
    let unconverted = 0;
    for (const row of rows) {
      if (row.goal.status === "archived") continue;
      const target = context.toBase(row.targetMinor, row.goal.currency);
      const saved = context.toBase(row.savedMinor, row.goal.currency);
      if (target === null || saved === null) {
        unconverted += 1;
        continue;
      }
      totalTarget += target;
      totalSaved += saved;
    }
    const contributionsByGoal = new Map<string, SavingsContribution[]>();
    for (const contribution of data.savingsContributions) {
      const list = contributionsByGoal.get(contribution.goalId) ?? [];
      list.push(contribution);
      contributionsByGoal.set(contribution.goalId, list);
    }
    for (const list of contributionsByGoal.values()) list.sort((a, b) => b.date.localeCompare(a.date));
    return {
      rows,
      totalSaved,
      totalTarget,
      unconverted,
      contributionsByGoal,
      completedCount: rows.filter((row) => row.isComplete).length,
      activeCount: rows.filter((row) => row.goal.status === "active").length,
    };
  }, [data, context, now]);

  if (!data || !derived) return null;

  const base = data.preferences.baseCurrency;
  const overallPercent = derived.totalTarget > 0 ? (derived.totalSaved / derived.totalTarget) * 100 : 0;
  const editingGoal = goalDialog.goalId ? (data.savingsGoals.find((goal) => goal.id === goalDialog.goalId) ?? null) : null;
  const contributeRow = contributeGoalId ? derived.rows.find((row) => row.goal.id === contributeGoalId) : undefined;

  const toggleArchive = async (row: GoalProgress) => {
    const nextStatus: GoalStatus = row.goal.status === "archived" ? (row.isComplete ? "completed" : "active") : "archived";
    try {
      await updateGoal(row.goal.id, { status: nextStatus });
      toast.success(nextStatus === "archived" ? `${row.goal.name} archived` : `${row.goal.name} restored`, {
        description: nextStatus === "archived" ? "Archived goals stay in history but are excluded from summaries." : "The goal is active again.",
      });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const removeContribution = async (contribution: SavingsContribution, goalName: string) => {
    try {
      await deleteContribution(contribution.id);
      toast.success("Contribution removed", {
        description: `${formatters.formatMoney(contribution.amountMinor, contribution.currency)} removed from ${goalName}.`,
        action: {
          label: "Undo",
          onClick: () => {
            void addContribution(contribution.goalId, {
              amountMinor: contribution.amountMinor,
              date: contribution.date,
              notes: contribution.notes,
            }).then(() => toast.success("Contribution restored"));
          },
        },
      });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteGoal(deleteTarget.id);
      toast.success(`“${deleteTarget.name}” deleted`, { description: "Its contribution history was removed with it." });
      setDeleteTarget(null);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Savings goals"
        description="Plan for the things that matter. Goal progress is calculated only from the contribution ledger, so every number is traceable to real entries you added."
      >
        <Button onClick={() => setGoalDialog({ open: true, goalId: null })}>
          <Plus className="size-4" aria-hidden />
          Create goal
        </Button>
      </PageHeader>

      {data.savingsGoals.length === 0 ? (
        <Card className="py-2">
          <CardContent className="pt-6">
            <EmptyState
              icon={Target}
              title="No savings goals yet"
              description="Create a goal such as an emergency fund, a new laptop, or a trip. Add contributions whenever you put money aside and PocketLedger tracks progress, remaining amount, and the pace needed to hit your date."
              action={
                <Button onClick={() => setGoalDialog({ open: true, goalId: null })}>
                  <Plus className="size-4" aria-hidden />
                  Create your first goal
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="gap-0 py-0">
            <div className="grid gap-5 p-5 md:grid-cols-[1.4fr_1fr_1fr]">
              <div className="space-y-2.5">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Total saved toward active goals · {base}</p>
                <p className="tabular text-[28px] leading-tight font-semibold tracking-tight">
                  {formatters.formatMoney(derived.totalSaved, base)}
                  <span className="text-base font-normal text-muted-foreground"> of {formatters.formatMoney(derived.totalTarget, base)}</span>
                </p>
                <ProgressBar value={overallPercent} label="Overall goal progress" />
                <p className="text-xs text-muted-foreground">
                  {Math.round(overallPercent)}% funded across {derived.activeCount + derived.completedCount} {derived.activeCount + derived.completedCount === 1 ? "goal" : "goals"}
                  {derived.unconverted > 0 ? ` · ${derived.unconverted} ${derived.unconverted === 1 ? "goal" : "goals"} without a manual exchange rate excluded` : ""}.
                </p>
              </div>
              <div className="flex flex-col justify-center gap-1 border-border md:border-l md:pl-5">
                <p className="text-xs text-muted-foreground">Completed goals</p>
                <p className="tabular text-2xl font-semibold">{derived.completedCount}</p>
                <p className="text-[11px] text-muted-foreground">Reached the full target amount</p>
              </div>
              <div className="flex flex-col justify-center gap-1 border-border md:border-l md:pl-5">
                <p className="text-xs text-muted-foreground">Contributions recorded</p>
                <p className="tabular text-2xl font-semibold">{data.savingsContributions.length}</p>
                <p className="text-[11px] text-muted-foreground">Every entry lives in the contribution ledger</p>
              </div>
            </div>
          </Card>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {derived.rows.map((row) => {
              const { goal } = row;
              const contributions = derived.contributionsByGoal.get(goal.id) ?? [];
              const expanded = expandedId === goal.id;
              const archived = goal.status === "archived";
              return (
                <Card
                  key={goal.id}
                  className={cn("gap-0 py-0 transition-shadow hover:shadow-sm", archived && "opacity-75", focusId === goal.id && "ring-2 ring-primary/40")}
                >
                  <div className="flex flex-1 flex-col gap-3.5 p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="flex size-10 shrink-0 items-center justify-center rounded-xl"
                          style={{ backgroundColor: `color-mix(in srgb, ${goal.color} 16%, transparent)`, color: goal.color }}
                        >
                          <IconGlyph icon={goal.icon} className="size-5" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{goal.name}</p>
                          <div className="mt-0.5 flex flex-wrap gap-1.5">
                            {row.isComplete ? (
                              <StatusPill tone="success">Goal reached</StatusPill>
                            ) : archived ? (
                              <StatusPill>Archived</StatusPill>
                            ) : row.isTargetOverdue ? (
                              <StatusPill tone="warning">Target date passed</StatusPill>
                            ) : (
                              <StatusPill tone="info">Active</StatusPill>
                            )}
                          </div>
                        </div>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${goal.name}`}>
                            <MoreHorizontal className="size-4" aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          <DropdownMenuItem onSelect={() => setGoalDialog({ open: true, goalId: goal.id })}>
                            <Pencil className="size-4" aria-hidden />
                            Edit goal
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => void toggleArchive(row)}>
                            {archived ? <ArchiveRestore className="size-4" aria-hidden /> : <Archive className="size-4" aria-hidden />}
                            {archived ? "Restore goal" : "Archive goal"}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onSelect={() => setDeleteTarget(goal)}>
                            <Trash2 className="size-4" aria-hidden />
                            Delete goal
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-end justify-between gap-2">
                        <p className="tabular text-xl leading-tight font-semibold tracking-tight">
                          {formatters.formatMoney(row.savedMinor, goal.currency)}
                          <span className="text-xs font-normal text-muted-foreground"> of {formatters.formatMoney(row.targetMinor, goal.currency)}</span>
                        </p>
                        <span className="tabular text-sm font-semibold">{Math.round(row.barPercent)}%</span>
                      </div>
                      <ProgressBar value={row.barPercent} label={`${goal.name} progress`} tone={row.isComplete ? "success" : "default"} />
                      <p className="text-xs text-muted-foreground">
                        {row.isComplete
                          ? row.savedMinor > row.targetMinor
                            ? `Fully funded — ${formatters.formatMoney(row.savedMinor - row.targetMinor, goal.currency)} above target.`
                            : "Fully funded. Nicely done."
                          : `${formatters.formatMoney(row.remainingMinor, goal.currency)} to go.`}
                      </p>
                    </div>

                    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg bg-muted/40 p-3 text-xs">
                      <div>
                        <dt className="text-muted-foreground">Target date</dt>
                        <dd className="font-medium">{goal.targetDate ? formatters.formatDate(goal.targetDate) : "No deadline"}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Monthly plan</dt>
                        <dd className="font-medium">
                          {goal.monthlyContributionMinor ? `${formatters.formatMoney(goal.monthlyContributionMinor, goal.currency)} / mo` : "Not set"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Needed per month</dt>
                        <dd className="font-medium">
                          {row.requiredMonthlyMinor !== null
                            ? row.requiredMonthlyMinor === 0
                              ? "Nothing left to save"
                              : `${formatters.formatMoney(row.requiredMonthlyMinor, goal.currency)} / mo`
                            : row.isTargetOverdue
                              ? "Deadline passed"
                              : "Add a target date"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">On pace for</dt>
                        <dd className="font-medium">
                          {row.estimatedCompletionDate
                            ? row.isComplete
                              ? "Complete"
                              : formatters.formatDate(row.estimatedCompletionDate)
                            : "Set a monthly plan"}
                        </dd>
                      </div>
                    </dl>

                    {goal.notes ? <p className="text-xs leading-relaxed text-muted-foreground">{goal.notes}</p> : null}

                    <div className="mt-auto flex flex-wrap gap-2 pt-1">
                      <Button type="button" size="sm" disabled={archived} onClick={() => setContributeGoalId(goal.id)}>
                        <HandCoins className="size-3.5" aria-hidden />
                        Add contribution
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => setGoalDialog({ open: true, goalId: goal.id })}>
                        <Pencil className="size-3.5" aria-hidden />
                        Edit
                      </Button>
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : goal.id)}
                        aria-expanded={expanded}
                        className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        History ({contributions.length})
                        <ChevronDown className={cn("size-3.5 transition-transform", expanded && "rotate-180")} aria-hidden />
                      </button>
                    </div>

                    {expanded ? (
                      <div className="rounded-lg border border-border">
                        {contributions.length === 0 ? (
                          <p className="px-3 py-3 text-xs text-muted-foreground">No contributions yet. Add the first one to start building progress.</p>
                        ) : (
                          <ul className="divide-y divide-border/70">
                            {contributions.map((contribution) => (
                              <li key={contribution.id} className="flex items-center gap-2 px-3 py-2 text-xs">
                                <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                                  <TrendingUp className="size-3" aria-hidden />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="tabular font-medium">+{formatters.formatMoney(contribution.amountMinor, contribution.currency)}</p>
                                  <p className="truncate text-muted-foreground">
                                    {formatters.formatDate(contribution.date)}
                                    {contribution.notes ? ` · ${contribution.notes}` : ""}
                                  </p>
                                </div>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  className="text-muted-foreground hover:text-destructive"
                                  aria-label={`Remove contribution of ${formatters.formatMoney(contribution.amountMinor, contribution.currency)} on ${formatters.formatDate(contribution.date)}`}
                                  onClick={() => void removeContribution(contribution, goal.name)}
                                >
                                  <Trash2 className="size-3.5" aria-hidden />
                                </Button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ) : null}
                  </div>
                </Card>
              );
            })}
          </div>

          <p className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">How goals work:</span> progress = total contributions ÷ target × 100. Contributions are ledger entries
            on the goal and do not create bank or cash transactions, so move money into savings with a transfer first if you want your account balances to
            reflect it. The estimated completion date assumes your planned monthly contribution continues unchanged.
          </p>
        </>
      )}

      <GoalFormDialog
        key={goalDialog.open ? (goalDialog.goalId ?? "new") : "closed"}
        open={goalDialog.open}
        goal={editingGoal}
        contributionCount={editingGoal ? (derived.contributionsByGoal.get(editingGoal.id)?.length ?? 0) : 0}
        onClose={() => {
          setGoalDialog({ open: false, goalId: null });
          clearNewParam();
        }}
      />

      <ContributionDialog
        key={contributeGoalId ?? "none"}
        row={contributeRow ?? null}
        onClose={() => setContributeGoalId(null)}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Delete “${deleteTarget?.name ?? "goal"}”?`}
        description="The goal and all of its contribution history are removed. Your accounts and transactions are not affected."
        confirmLabel="Delete goal"
        destructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}

function GoalFormDialog({
  open,
  goal,
  contributionCount,
  onClose,
}: {
  open: boolean;
  goal: SavingsGoal | null;
  contributionCount: number;
  onClose: () => void;
}) {
  const formatters = useFormatters();
  const idPrefix = useId();
  const isEdit = Boolean(goal);

  const [name, setName] = useState(goal?.name ?? "");
  const [target, setTarget] = useState(minorToInput(goal?.targetAmountMinor ?? 0));
  const [currency, setCurrency] = useState<CurrencyCode>(goal?.currency ?? formatters.prefs.baseCurrency);
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? "");
  const [monthly, setMonthly] = useState(minorToInput(goal?.monthlyContributionMinor ?? null));
  const [color, setColor] = useState(goal?.color ?? GOAL_PALETTE[0]);
  const [icon, setIcon] = useState(goal?.icon ?? "shield");
  const [notes, setNotes] = useState(goal?.notes ?? "");
  const [errors, setErrors] = useState<{ name?: string; target?: string; monthly?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  const currencyLocked = isEdit && contributionCount > 0;

  const submit = async () => {
    setErrors({});
    const next: typeof errors = {};
    if (!name.trim()) next.name = "Give the goal a name";
    const targetMinor = parseAmountInput(target);
    if (targetMinor === null || targetMinor <= 0) next.target = "Enter a target greater than zero";
    let monthlyMinor: number | null = null;
    if (monthly.trim()) {
      const parsed = parseAmountInput(monthly);
      if (parsed === null || parsed < 0) next.monthly = "Enter a valid monthly contribution or leave it empty";
      else monthlyMinor = parsed;
    }
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }
    setSaving(true);
    try {
      const input: GoalInput = {
        name: name.trim(),
        targetAmountMinor: targetMinor as number,
        currency,
        targetDate: targetDate || null,
        monthlyContributionMinor: monthlyMinor,
        icon,
        color,
        notes: notes.trim(),
      };
      if (isEdit && goal) {
        await updateGoal(goal.id, input);
        toast.success("Goal updated");
      } else {
        const created = await createGoal(input);
        toast.success("Savings goal created", { description: `${created.name} · target ${formatters.formatMoney(created.targetAmountMinor, created.currency)}` });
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
          <DialogTitle className="text-lg">{isEdit ? "Edit savings goal" : "Create savings goal"}</DialogTitle>
          <DialogDescription>Set the target and an optional date or monthly plan. Progress starts from the contributions you add.</DialogDescription>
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
            <Label htmlFor={`${idPrefix}-name`}>Goal name</Label>
            <Input id={`${idPrefix}-name`} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Emergency fund" aria-invalid={Boolean(errors.name)} autoComplete="off" />
            <FieldError message={errors.name} />
          </div>

          <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-target`}>Target amount</Label>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">{formatters.symbol(currency)}</span>
                <Input
                  id={`${idPrefix}-target`}
                  inputMode="decimal"
                  className="tabular pl-9"
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                  placeholder="0"
                  aria-invalid={Boolean(errors.target)}
                  autoComplete="off"
                />
              </div>
              <FieldError message={errors.target} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-currency`}>Currency</Label>
              <Select value={currency} onValueChange={(value) => setCurrency(value as CurrencyCode)} disabled={currencyLocked}>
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
              {currencyLocked ? <p className="text-[11px] text-muted-foreground">Locked: contributions exist.</p> : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-date`}>
                Target date <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input id={`${idPrefix}-date`} type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} />
              <p className="text-[11px] text-muted-foreground">Used to calculate the monthly amount needed to stay on track.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-monthly`}>
                Monthly contribution <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">{formatters.symbol(currency)}</span>
                <Input
                  id={`${idPrefix}-monthly`}
                  inputMode="decimal"
                  className="tabular pl-9"
                  value={monthly}
                  onChange={(event) => setMonthly(event.target.value)}
                  placeholder="0"
                  aria-invalid={Boolean(errors.monthly)}
                  autoComplete="off"
                />
              </div>
              <p className="text-[11px] text-muted-foreground">Powers the estimated completion date.</p>
              <FieldError message={errors.monthly} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Colour</p>
              <ColorSwatchPicker value={color} onChange={setColor} colors={GOAL_PALETTE} />
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Icon</p>
              <IconPicker value={icon} onChange={setIcon} icons={GOAL_ICONS} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-notes`}>
              Notes <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea id={`${idPrefix}-notes`} rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Why this goal matters or where the money is kept" />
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
              {isEdit ? "Save changes" : "Create goal"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ContributionDialog({ row, onClose }: { row: GoalProgress | null; onClose: () => void }) {
  const formatters = useFormatters();
  const idPrefix = useId();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIso());
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<{ amount?: string; date?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  if (!row) return null;
  const { goal } = row;

  const submit = async () => {
    setErrors({});
    const next: typeof errors = {};
    const amountMinor = parseAmountInput(amount);
    if (amountMinor === null || amountMinor <= 0) next.amount = "Enter a contribution greater than zero";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) next.date = "Choose a date";
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }
    setSaving(true);
    try {
      await addContribution(goal.id, { amountMinor: amountMinor as number, date, notes: notes.trim() });
      const reachesTarget = !row.isComplete && row.savedMinor + (amountMinor as number) >= row.targetMinor;
      toast.success(reachesTarget ? `${goal.name} reached its target!` : "Contribution added", {
        description: reachesTarget
          ? `${formatters.formatMoney((amountMinor as number), goal.currency)} added. The goal is now marked as completed.`
          : `${formatters.formatMoney((amountMinor as number), goal.currency)} added toward ${goal.name}.`,
      });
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
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="gap-0 p-5 sm:max-w-md sm:p-6">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-lg">Add contribution</DialogTitle>
          <DialogDescription>
            {goal.name} · {formatters.formatMoney(row.savedMinor, goal.currency)} saved of {formatters.formatMoney(row.targetMinor, goal.currency)}. Contributions are
            tracked in this goal’s ledger; they do not move money between accounts.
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
          <div className="grid gap-4 sm:grid-cols-[1fr_150px]">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-amount`}>Amount ({goal.currency})</Label>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">{formatters.symbol(goal.currency)}</span>
                <Input
                  id={`${idPrefix}-amount`}
                  inputMode="decimal"
                  autoFocus
                  autoComplete="off"
                  className="tabular pl-9"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0"
                  aria-invalid={Boolean(errors.amount)}
                />
              </div>
              <FieldError message={errors.amount} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-date`}>Date</Label>
              <Input id={`${idPrefix}-date`} type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-invalid={Boolean(errors.date)} />
              <FieldError message={errors.date} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-notes`}>
              Note <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input id={`${idPrefix}-notes`} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="e.g. May savings transfer" autoComplete="off" />
          </div>
          {errors.form ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {errors.form}
            </p>
          ) : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <CalendarDays className="size-4" aria-hidden />}
              Add contribution
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
