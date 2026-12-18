"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import {
  ArrowUpRight,
  Bell,
  CalendarDays,
  CalendarPlus,
  ChartPie,
  Check,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  PiggyBank,
  Plus,
  ReceiptText,
  Repeat,
  Target,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/hooks/use-app-data";
import { useFormatters } from "@/hooks/use-format";
import { classifyDueDate, occurrencesInRange, type UpcomingStatus } from "@/lib/calculations/recurring";
import { getBudgetWindow } from "@/lib/calculations/budgets";
import { toIsoDate } from "@/lib/formatting/date";
import { errorMessage } from "@/lib/errors";
import { recordRecurringPayment } from "@/lib/repositories/recurring";
import { createReminder, deleteReminder } from "@/lib/repositories/extras";
import type { AppData } from "@/lib/db/app-data";
import type { CalendarReminder, CurrencyCode, RecurringPayment } from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldError, Money, PageHeader, StatusPill, type StatusTone } from "@/components/shared/atoms";

type EventKind = "bill" | "income" | "budget" | "goal-target" | "goal-contribution" | "reminder";

interface CalendarEvent {
  id: string;
  date: string;
  kind: EventKind;
  title: string;
  subtitle: string;
  amountMinor?: number;
  currency?: CurrencyCode;
  statusLabel?: string;
  statusTone?: StatusTone;
  rule?: RecurringPayment;
  reminder?: CalendarReminder;
  href?: string;
  hrefLabel?: string;
  canRecord?: boolean;
}

const EVENT_META: Record<EventKind, { label: string; icon: LucideIcon; dot: string; tile: string }> = {
  bill: { label: "Bill or subscription", icon: ReceiptText, dot: "bg-[var(--chart-4)]", tile: "bg-warning/15 text-[color-mix(in_oklch,var(--warning),black_25%)] dark:text-warning" },
  income: { label: "Expected income", icon: ArrowUpRight, dot: "bg-[var(--chart-1)]", tile: "bg-success/10 text-success" },
  budget: { label: "Budget period", icon: ChartPie, dot: "bg-[var(--chart-3)]", tile: "bg-info/10 text-info" },
  "goal-target": { label: "Goal target date", icon: Target, dot: "bg-[var(--chart-5)]", tile: "bg-accent text-accent-foreground" },
  "goal-contribution": { label: "Savings contribution", icon: PiggyBank, dot: "bg-[var(--chart-6)]", tile: "bg-muted text-muted-foreground" },
  reminder: { label: "Reminder", icon: Bell, dot: "bg-foreground/50", tile: "bg-muted text-foreground" },
};

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const STATUS_TONE: Record<UpcomingStatus, StatusTone> = {
  overdue: "danger",
  "due-today": "warning",
  "due-soon": "info",
  upcoming: "neutral",
};

function buildEvents(data: AppData, range: { start: string; end: string }, today: string): CalendarEvent[] {
  const events: CalendarEvent[] = [];

  // Recurring bills, subscriptions, and expected income that have not been recorded yet.
  for (const rule of data.recurringPayments) {
    if (rule.status !== "active") continue;
    for (const date of occurrencesInRange(rule, range)) {
      if (date < rule.nextDueDate) continue;
      const isNext = date === rule.nextDueDate;
      const due = isNext ? classifyDueDate(date, today, rule.reminderDaysBefore) : null;
      const overdue = isNext && due?.status === "overdue";
      events.push({
        id: `rec:${rule.id}:${date}`,
        date,
        kind: rule.type === "income" ? "income" : "bill",
        title: rule.name,
        subtitle:
          rule.frequency === "monthly"
            ? "Recurring · scheduled payment"
            : `Recurring · ${rule.frequency.replace("_", " ")}`,
        amountMinor: rule.amountMinor,
        currency: rule.currency,
        statusLabel: overdue
          ? `Overdue by ${Math.abs(due?.daysUntil ?? 0)}d`
          : isNext && due?.status === "due-today"
            ? "Due today"
            : isNext && due?.status === "due-soon"
              ? `Due in ${due.daysUntil}d`
              : isNext
                ? "Next due"
                : "Scheduled",
        statusTone: overdue ? "danger" : isNext && due ? STATUS_TONE[due.status] : "neutral",
        rule,
        canRecord: isNext,
        href: "/app/recurring",
        hrefLabel: "Open recurring payments",
      });
    }
  }

  // Budget period boundaries.
  const rangeStart = parseISO(range.start);
  const rangeEnd = parseISO(range.end);
  for (const budget of data.budgets) {
    if (budget.period === "monthly") {
      let cursor = startOfMonth(rangeStart);
      while (cursor <= rangeEnd) {
        const window = getBudgetWindow(budget, cursor);
        if (window && window.start >= range.start && window.start <= range.end) {
          events.push({
            id: `budget:${budget.id}:${window.key}`,
            date: window.start,
            kind: "budget",
            title: `${budget.name} period starts`,
            subtitle: `Budget window · ${window.label}`,
            href: "/app/budgets",
            hrefLabel: "Open budgets",
          });
        }
        cursor = addMonths(cursor, 1);
      }
    } else if (budget.period === "weekly") {
      let cursor = parseISO(budget.startDate);
      let guard = 0;
      while (cursor < rangeStart && guard < 400) {
        cursor = addWeeks(cursor, 1);
        guard += 1;
      }
      let count = 0;
      while (cursor <= rangeEnd && count < 10) {
        if (!budget.endDate || toIsoDate(cursor) <= budget.endDate) {
          events.push({
            id: `budget:${budget.id}:${toIsoDate(cursor)}`,
            date: toIsoDate(cursor),
            kind: "budget",
            title: `${budget.name} week starts`,
            subtitle: "Weekly budget window",
            href: "/app/budgets",
            hrefLabel: "Open budgets",
          });
        }
        cursor = addWeeks(cursor, 1);
        count += 1;
      }
    } else if (budget.startDate >= range.start && budget.startDate <= range.end) {
      events.push({
        id: `budget:${budget.id}:start`,
        date: budget.startDate,
        kind: "budget",
        title: `${budget.name} budget starts`,
        subtitle: budget.endDate ? `Custom window ends ${budget.endDate}` : "Custom budget window",
        href: "/app/budgets",
        hrefLabel: "Open budgets",
      });
    }
  }

  // Savings goals: target dates and recorded contributions.
  const goalById = new Map(data.savingsGoals.map((goal) => [goal.id, goal]));
  for (const goal of data.savingsGoals) {
    if (goal.status === "archived") continue;
    if (goal.targetDate && goal.targetDate >= range.start && goal.targetDate <= range.end) {
      events.push({
        id: `goal-target:${goal.id}`,
        date: goal.targetDate,
        kind: "goal-target",
        title: `Target date: ${goal.name}`,
        subtitle: "Savings goal deadline",
        amountMinor: goal.targetAmountMinor,
        currency: goal.currency,
        href: "/app/goals",
        hrefLabel: "Open savings goals",
      });
    }
  }
  for (const contribution of data.savingsContributions) {
    if (contribution.date < range.start || contribution.date > range.end) continue;
    const goal = goalById.get(contribution.goalId);
    if (!goal) continue;
    events.push({
      id: `contrib:${contribution.id}`,
      date: contribution.date,
      kind: "goal-contribution",
      title: `Contribution to ${goal.name}`,
      subtitle: contribution.notes || "Recorded savings contribution",
      amountMinor: contribution.amountMinor,
      currency: contribution.currency,
      href: "/app/goals",
      hrefLabel: "Open savings goals",
    });
  }

  // User reminders.
  for (const reminder of data.reminders) {
    if (reminder.date < range.start || reminder.date > range.end) continue;
    events.push({
      id: `reminder:${reminder.id}`,
      date: reminder.date,
      kind: "reminder",
      title: reminder.title,
      subtitle: reminder.notes || "Personal reminder",
      reminder,
    });
  }

  return events.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
}

export function CalendarView() {
  const data = useAppData();
  const formatters = useFormatters();
  const [today] = useState(() => new Date());
  const todayIsoValue = toIsoDate(today);

  const [view, setView] = useState<"month" | "week">("month");
  const [anchor, setAnchor] = useState(() => startOfMonth(today));
  const [selectedDate, setSelectedDate] = useState(todayIsoValue);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [reminderDialog, setReminderDialog] = useState<{ open: boolean; date: string; title: string; notes: string; error?: string; saving?: boolean }>({
    open: false,
    date: todayIsoValue,
    title: "",
    notes: "",
  });

  const weekStartsOn = (data?.preferences.firstDayOfWeek ?? 0) as 0 | 1 | 6;

  const grid = useMemo(() => {
    if (view === "month") {
      const monthStart = startOfMonth(anchor);
      const monthEnd = endOfMonth(anchor);
      const start = startOfWeek(monthStart, { weekStartsOn });
      const end = endOfWeek(monthEnd, { weekStartsOn });
      return { start, end, days: eachDayOfInterval({ start, end }) };
    }
    const start = startOfWeek(anchor, { weekStartsOn });
    const end = endOfWeek(anchor, { weekStartsOn });
    return { start, end, days: eachDayOfInterval({ start, end }) };
  }, [anchor, view, weekStartsOn]);

  const events = useMemo(() => {
    if (!data) return [];
    return buildEvents(data, { start: toIsoDate(grid.start), end: toIsoDate(grid.end) }, todayIsoValue);
  }, [data, grid, todayIsoValue]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const event of events) {
      const list = map.get(event.date);
      if (list) list.push(event);
      else map.set(event.date, [event]);
    }
    return map;
  }, [events]);

  const weekdays = useMemo(() => {
    const start = startOfWeek(today, { weekStartsOn });
    return Array.from({ length: 7 }, (_, index) => WEEKDAY_NAMES[addDays(start, index).getDay()]);
  }, [today, weekStartsOn]);

  if (!data) return null;

  const selectedEvents = eventsByDate.get(selectedDate) ?? [];
  const selectedDateObject = parseISO(selectedDate);
  const heading =
    view === "month"
      ? format(anchor, "MMMM yyyy")
      : `${format(grid.start, "d MMM")} – ${format(grid.end, "d MMM yyyy")}`;

  const navigate = (direction: -1 | 0 | 1) => {
    if (direction === 0) {
      setAnchor(view === "month" ? startOfMonth(today) : startOfWeek(today, { weekStartsOn }));
      setSelectedDate(todayIsoValue);
      return;
    }
    const nextAnchor = view === "month" ? addMonths(anchor, direction) : addWeeks(anchor, direction);
    setAnchor(nextAnchor);
    setSelectedDate(toIsoDate(view === "month" ? startOfMonth(nextAnchor) : startOfWeek(nextAnchor, { weekStartsOn })));
  };

  const record = async (event: CalendarEvent) => {
    if (!event.rule) return;
    setRecordingId(event.rule.id);
    try {
      const { transaction, rule } = await recordRecurringPayment(event.rule.id);
      toast.success(`${event.rule.name} recorded`, {
        description: `${formatters.formatMoney(transaction.amountMinor, transaction.currency)} posted on ${formatters.formatDate(transaction.date)}. Next due ${formatters.formatDate(rule.nextDueDate)}.`,
      });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setRecordingId(null);
    }
  };

  const removeReminder = async (reminder: CalendarReminder) => {
    try {
      await deleteReminder(reminder.id);
      toast.success("Reminder deleted");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const saveReminder = async () => {
    if (!reminderDialog.title.trim()) {
      setReminderDialog((prev) => ({ ...prev, error: "Give the reminder a short title" }));
      return;
    }
    setReminderDialog((prev) => ({ ...prev, saving: true, error: undefined }));
    try {
      const created = await createReminder({ title: reminderDialog.title.trim(), date: reminderDialog.date, notes: reminderDialog.notes.trim() });
      toast.success("Reminder added", { description: `${created.title} · ${formatters.formatDate(created.date)}` });
      setSelectedDate(created.date);
      setAnchor(view === "month" ? startOfMonth(parseISO(created.date)) : startOfWeek(parseISO(created.date), { weekStartsOn }));
      setReminderDialog({ open: false, date: created.date, title: "", notes: "" });
    } catch (error) {
      setReminderDialog((prev) => ({ ...prev, saving: false, error: errorMessage(error) }));
    }
  };

  const openReminderDialog = (date: string) => setReminderDialog({ open: true, date, title: "", notes: "" });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Financial calendar"
        description="See recurring bills, subscription renewals, expected income, budget period boundaries, savings milestones, and your own reminders on one calendar."
      >
        <Button variant="outline" onClick={() => openReminderDialog(selectedDate)}>
          <CalendarPlus className="size-4" aria-hidden />
          Add reminder
        </Button>
      </PageHeader>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_350px]">
        <Card className="gap-4">
          <div className="flex flex-col gap-3 px-4 pt-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:pt-6">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon-sm" onClick={() => navigate(-1)} aria-label={view === "month" ? "Previous month" : "Previous week"}>
                <ChevronLeft className="size-4" aria-hidden />
              </Button>
              <Button variant="outline" size="sm" onClick={() => navigate(0)}>
                Today
              </Button>
              <Button variant="outline" size="icon-sm" onClick={() => navigate(1)} aria-label={view === "month" ? "Next month" : "Next week"}>
                <ChevronRight className="size-4" aria-hidden />
              </Button>
              <h2 className="ml-1 text-base font-medium" aria-live="polite">
                {heading}
              </h2>
            </div>
            <div role="group" aria-label="Calendar view" className="flex w-fit rounded-lg bg-muted p-0.5">
              {(["month", "week"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={view === option}
                  onClick={() => {
                    setView(option);
                    setAnchor(option === "month" ? startOfMonth(parseISO(selectedDate)) : startOfWeek(parseISO(selectedDate), { weekStartsOn }));
                  }}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    view === option ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option} view
                </button>
              ))}
            </div>
          </div>

          <CardContent className="px-2 pb-3 sm:px-6 sm:pb-6">
            {view === "month" ? (
              <div className="overflow-hidden rounded-xl border border-border">
                <div className="grid grid-cols-7 bg-muted/50">
                  {weekdays.map((day) => (
                    <div key={day} className="px-2 py-2 text-center text-[11px] font-medium text-muted-foreground">
                      <span className="hidden sm:inline">{day}</span>
                      <span className="sm:hidden">{day.slice(0, 1)}</span>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7">
                  {grid.days.map((day) => {
                    const iso = toIsoDate(day);
                    const dayEvents = eventsByDate.get(iso) ?? [];
                    const inMonth = isSameMonth(day, anchor);
                    const isToday = iso === todayIsoValue;
                    const selected = iso === selectedDate;
                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => setSelectedDate(iso)}
                        aria-pressed={selected}
                        aria-label={`${format(day, "d MMMM yyyy")}${dayEvents.length > 0 ? `, ${dayEvents.length} ${dayEvents.length === 1 ? "event" : "events"}` : ", no events"}`}
                        className={cn(
                          "relative flex min-h-[74px] flex-col gap-1 border-t border-r border-border p-1.5 text-left align-top transition-colors outline-none last:border-r-0 focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring sm:min-h-[106px] sm:p-2",
                          inMonth ? "bg-card hover:bg-muted/40" : "bg-muted/25 text-muted-foreground hover:bg-muted/50",
                          selected && "bg-primary/[0.055]",
                        )}
                      >
                        <span
                          className={cn(
                            "tabular inline-flex size-6 items-center justify-center rounded-full text-xs font-medium",
                            isToday && "bg-primary text-primary-foreground",
                            selected && !isToday && "ring-1 ring-primary",
                          )}
                        >
                          {format(day, "d")}
                        </span>

                        {/* Mobile: compact dots so cells stay legible at 320px */}
                        <span className="flex flex-wrap gap-1 sm:hidden" aria-hidden>
                          {dayEvents.slice(0, 4).map((event) => (
                            <span key={event.id} className={cn("size-1.5 rounded-full", EVENT_META[event.kind].dot)} />
                          ))}
                        </span>

                        {/* sm+: short event chips */}
                        <span className="hidden min-w-0 flex-col gap-0.5 sm:flex" aria-hidden>
                          {dayEvents.slice(0, 2).map((event) => (
                            <span
                              key={event.id}
                              className="flex min-w-0 items-center gap-1 rounded px-1 py-0.5 text-[10.5px] leading-tight"
                              style={{ backgroundColor: "color-mix(in oklch, var(--foreground) 5%, transparent)" }}
                            >
                              <span className={cn("size-1.5 shrink-0 rounded-full", EVENT_META[event.kind].dot)} />
                              <span className="truncate">{event.title}</span>
                            </span>
                          ))}
                          {dayEvents.length > 2 ? <span className="px-1 text-[10px] text-muted-foreground">+{dayEvents.length - 2} more</span> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-7">
                {grid.days.map((day) => {
                  const iso = toIsoDate(day);
                  const dayEvents = eventsByDate.get(iso) ?? [];
                  const isToday = iso === todayIsoValue;
                  const selected = iso === selectedDate;
                  return (
                    <div
                      key={iso}
                      className={cn(
                        "flex min-h-[150px] flex-col gap-2 rounded-xl border p-2.5 transition-colors",
                        selected ? "border-primary bg-primary/[0.035]" : "border-border",
                        isToday && !selected && "border-primary/40",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedDate(iso)}
                        aria-pressed={selected}
                        className="flex items-center justify-between gap-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="text-xs font-medium">{format(day, "EEE d MMM")}</span>
                        {isToday ? <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">Today</span> : null}
                      </button>
                      {dayEvents.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground">No events</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {dayEvents.map((event) => (
                            <li key={event.id} className="flex items-start gap-1.5 text-[11px] leading-snug">
                              <span className={cn("mt-1 size-1.5 shrink-0 rounded-full", EVENT_META[event.kind].dot)} aria-hidden />
                              <span className="min-w-0">
                                <span className="block truncate font-medium">{event.title}</span>
                                {event.amountMinor !== undefined && event.currency ? (
                                  <Money amountMinor={event.amountMinor} currency={event.currency} className="text-[10.5px] text-muted-foreground" />
                                ) : null}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-2 text-[11px] text-muted-foreground sm:px-0">
              {(Object.keys(EVENT_META) as EventKind[]).map((kind) => (
                <span key={kind} className="inline-flex items-center gap-1.5">
                  <span className={cn("size-2 rounded-full", EVENT_META[kind].dot)} aria-hidden />
                  {EVENT_META[kind].label}
                </span>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Selected day panel */}
        <Card className="h-fit gap-4 xl:sticky xl:top-20">
          <div className="space-y-1 px-4 pt-4 sm:px-6 sm:pt-6">
            <p className="text-[11px] font-medium tracking-[0.14em] text-muted-foreground uppercase">Selected day</p>
            <h2 className="text-base font-medium">{format(selectedDateObject, "EEEE, d MMMM yyyy")}</h2>
            <p className="text-xs text-muted-foreground">
              {selectedEvents.length === 0 ? "Nothing scheduled." : `${selectedEvents.length} scheduled ${selectedEvents.length === 1 ? "event" : "events"}`}
            </p>
          </div>
          <CardContent className="space-y-3 px-4 sm:px-6">
            {selectedEvents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-5 text-center">
                <CalendarDays className="mx-auto mb-2 size-5 text-muted-foreground" aria-hidden />
                <p className="text-sm font-medium">No scheduled money events</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Bills, renewals, income, budget boundaries, and goal dates appear here. You can also add a personal reminder for this day.
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {selectedEvents.map((event) => {
                  const meta = EVENT_META[event.kind];
                  const Icon = meta.icon;
                  return (
                    <li key={event.id} className="rounded-xl border border-border p-3">
                      <div className="flex items-start gap-2.5">
                        <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg", meta.tile)}>
                          <Icon className="size-4" aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                            <p className="text-sm leading-snug font-medium">{event.title}</p>
                            {event.amountMinor !== undefined && event.currency ? (
                              <Money amountMinor={event.amountMinor} currency={event.currency} className="shrink-0 text-sm font-semibold" />
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{event.subtitle}</p>
                          {event.statusLabel ? (
                            <div className="mt-1.5">
                              <StatusPill tone={event.statusTone}>{event.statusLabel}</StatusPill>
                            </div>
                          ) : null}
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            {event.canRecord && event.rule ? (
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={recordingId === event.rule.id}
                                onClick={() => void record(event)}
                              >
                                {recordingId === event.rule.id ? <LoaderCircle className="size-3 animate-spin" aria-hidden /> : <Check className="size-3" aria-hidden />}
                                {event.rule.type === "income" ? "Record income" : "Record payment"}
                              </Button>
                            ) : null}
                            {event.href ? (
                              <Button asChild size="xs" variant="ghost">
                                <Link href={event.href}>
                                  {event.hrefLabel ?? "Open"} <ChevronRight className="size-3" aria-hidden />
                                </Link>
                              </Button>
                            ) : null}
                            {event.reminder ? (
                              <Button
                                type="button"
                                size="xs"
                                variant="ghost"
                                className="text-muted-foreground hover:text-destructive"
                                onClick={() => void removeReminder(event.reminder!)}
                              >
                                <Trash2 className="size-3" aria-hidden />
                                Delete reminder
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => openReminderDialog(selectedDate)}>
              <Plus className="size-3.5" aria-hidden />
              Add reminder for this day
            </Button>

            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Recurring events are a projection of active schedules — they only become real transactions when you record a payment from the
              next due date. Nothing is created automatically.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Reminder dialog */}
      <Dialog
        open={reminderDialog.open}
        onOpenChange={(open) => {
          if (!open) setReminderDialog((prev) => ({ ...prev, open: false, error: undefined }));
        }}
      >
        <DialogContent className="gap-0 p-5 sm:max-w-md sm:p-6">
          <DialogHeader className="mb-4">
            <DialogTitle className="text-lg">Add a reminder</DialogTitle>
            <DialogDescription>Personal reminders appear on the calendar next to bills and budget events.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void saveReminder();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="reminder-title">Reminder</Label>
              <Input
                id="reminder-title"
                autoFocus
                autoComplete="off"
                value={reminderDialog.title}
                onChange={(event) => setReminderDialog((prev) => ({ ...prev, title: event.target.value, error: undefined }))}
                placeholder="e.g. Pay credit card statement"
                aria-invalid={Boolean(reminderDialog.error)}
              />
              <FieldError message={reminderDialog.error} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reminder-date">Date</Label>
              <Input
                id="reminder-date"
                type="date"
                value={reminderDialog.date}
                onChange={(event) => setReminderDialog((prev) => ({ ...prev, date: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reminder-notes">
                Notes <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Textarea
                id="reminder-notes"
                rows={2}
                value={reminderDialog.notes}
                onChange={(event) => setReminderDialog((prev) => ({ ...prev, notes: event.target.value }))}
                placeholder="Anything worth remembering"
              />
            </div>
            <DialogFooter className="pt-1">
              <Button type="button" variant="outline" onClick={() => setReminderDialog((prev) => ({ ...prev, open: false }))} disabled={reminderDialog.saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={reminderDialog.saving}>
                {reminderDialog.saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Bell className="size-4" aria-hidden />}
                Save reminder
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <Repeat className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        The calendar is a read-only projection of your schedules plus your reminders. To change a bill, edit the schedule in Recurring payments.
      </p>
    </div>
  );
}
