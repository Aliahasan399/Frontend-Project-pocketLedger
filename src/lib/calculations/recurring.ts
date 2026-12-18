import { addDays, addMonths, parseISO } from "date-fns";
import type { RecurringFrequency, RecurringPayment } from "@/types/domain";
import type { DateRange } from "@/lib/dates/periods";
import { toIsoDate } from "@/lib/formatting/date";
import { daysBetween } from "@/lib/formatting/date";

/**
 * Recurring schedule model
 * ------------------------
 * Every schedule is anchored to its `startDate`. The n-th occurrence is
 * computed from the anchor (never by repeatedly adding to an already-clamped
 * date) so a bill on the 31st lands on Feb 28, then returns to Mar 31.
 */
export function occurrenceDate(
  startDate: string,
  frequency: RecurringFrequency,
  interval: number,
  index: number,
): string {
  const anchor = parseISO(startDate);
  const step = Math.max(1, Math.floor(interval || 1));
  switch (frequency) {
    case "weekly":
      return toIsoDate(addDays(anchor, 7 * index));
    case "biweekly":
      return toIsoDate(addDays(anchor, 14 * index));
    case "monthly":
      return toIsoDate(addMonths(anchor, index));
    case "bimonthly":
      return toIsoDate(addMonths(anchor, 2 * index));
    case "quarterly":
      return toIsoDate(addMonths(anchor, 3 * index));
    case "yearly":
      return toIsoDate(addMonths(anchor, 12 * index));
    case "custom":
    default:
      return toIsoDate(addDays(anchor, step * index));
  }
}

const MAX_ITERATIONS = 4000;

/** First occurrence on or after `date`, or null if the schedule has ended. */
export function firstOccurrenceOnOrAfter(rule: Pick<RecurringPayment, "startDate" | "frequency" | "interval" | "endDate">, date: string): string | null {
  if (date <= rule.startDate) {
    return isAfterEnd(rule.startDate, rule.endDate) ? null : rule.startDate;
  }
  let estimate = 0;
  if (rule.frequency === "weekly") estimate = Math.max(0, Math.floor(daysBetween(rule.startDate, date) / 7) - 1);
  else if (rule.frequency === "biweekly") estimate = Math.max(0, Math.floor(daysBetween(rule.startDate, date) / 14) - 1);
  else if (rule.frequency === "monthly" || rule.frequency === "bimonthly" || rule.frequency === "quarterly" || rule.frequency === "yearly") {
    const monthsPerStep = rule.frequency === "monthly" ? 1 : rule.frequency === "bimonthly" ? 2 : rule.frequency === "quarterly" ? 3 : 12;
    const days = Math.max(1, daysBetween(rule.startDate, date));
    estimate = Math.max(0, Math.floor(days / (30.44 * monthsPerStep)) - 1);
  } else {
    estimate = Math.max(0, Math.floor(daysBetween(rule.startDate, date) / Math.max(1, rule.interval)) - 1);
  }

  for (let index = estimate; index < estimate + MAX_ITERATIONS; index += 1) {
    const candidate = occurrenceDate(rule.startDate, rule.frequency, rule.interval, index);
    if (candidate >= date) return isAfterEnd(candidate, rule.endDate) ? null : candidate;
  }
  return null;
}

function isAfterEnd(date: string, endDate?: string | null): boolean {
  return Boolean(endDate && date > endDate);
}

/** All scheduled dates within a calendar range, capped to avoid runaway loops. */
export function occurrencesInRange(
  rule: Pick<RecurringPayment, "startDate" | "frequency" | "interval" | "endDate">,
  range: DateRange,
): string[] {
  const results: string[] = [];
  const first = firstOccurrenceOnOrAfter(rule, range.start) ?? null;
  if (!first || first > range.end) return results;

  // Locate the index of the first in-range occurrence, then walk forward.
  let index = 0;
  for (let probe = 0; probe < MAX_ITERATIONS; probe += 1) {
    const candidate = occurrenceDate(rule.startDate, rule.frequency, rule.interval, probe);
    if (candidate >= first) {
      index = probe;
      break;
    }
  }
  for (let step = 0; step < 600; step += 1) {
    const candidate = occurrenceDate(rule.startDate, rule.frequency, rule.interval, index + step);
    if (candidate > range.end) break;
    if (isAfterEnd(candidate, rule.endDate)) break;
    if (candidate >= range.start) results.push(candidate);
  }
  return results;
}

/** Next unpaid due date strictly after the date it was just recorded on. */
export function advanceDueDate(rule: RecurringPayment, recordedDate: string): string | null {
  let index = 0;
  for (let probe = 0; probe < MAX_ITERATIONS; probe += 1) {
    const candidate = occurrenceDate(rule.startDate, rule.frequency, rule.interval, probe);
    if (candidate > recordedDate) {
      index = probe;
      break;
    }
    index = probe + 1;
  }
  const next = occurrenceDate(rule.startDate, rule.frequency, rule.interval, index);
  return isAfterEnd(next, rule.endDate) ? null : next;
}

/** True when the stored next due date is in the future relative to today. */
export function isDueDateFuture(date: string, today: string): boolean {
  return date > today;
}

export type UpcomingStatus = "overdue" | "due-today" | "due-soon" | "upcoming";

export interface UpcomingPayment {
  rule: RecurringPayment;
  dueDate: string;
  daysUntil: number;
  status: UpcomingStatus;
}

export function classifyDueDate(dueDate: string, today: string, reminderDays = 7): { daysUntil: number; status: UpcomingStatus } {
  const daysUntil = daysBetween(today, dueDate);
  if (daysUntil < 0) return { daysUntil, status: "overdue" };
  if (daysUntil === 0) return { daysUntil, status: "due-today" };
  if (daysUntil <= Math.max(reminderDays, 0)) return { daysUntil, status: "due-soon" };
  return { daysUntil, status: "upcoming" };
}

/**
 * Next due payment for every active rule due within `withinDays`. Overdue
 * payments are always included so they cannot be silently hidden.
 */
export function getUpcomingPayments(
  rules: RecurringPayment[],
  today: string,
  withinDays = 14,
): UpcomingPayment[] {
  const horizon = toIsoDate(addDays(parseISO(today), withinDays));
  const rows: UpcomingPayment[] = [];
  for (const rule of rules) {
    if (rule.status !== "active") continue;
    if (rule.nextDueDate > horizon) continue;
    if (rule.endDate && rule.nextDueDate > rule.endDate) continue;
    const { daysUntil, status } = classifyDueDate(rule.nextDueDate, today, rule.reminderDaysBefore);
    rows.push({ rule, dueDate: rule.nextDueDate, daysUntil, status });
  }
  return rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** Number of days in one billing step, used for custom-interval estimates. */
function averageStepDays(frequency: RecurringFrequency, interval: number): number {
  switch (frequency) {
    case "weekly":
      return 7;
    case "biweekly":
      return 14;
    case "monthly":
      return 365.25 / 12;
    case "bimonthly":
      return 365.25 / 6;
    case "quarterly":
      return 365.25 / 4;
    case "yearly":
      return 365.25;
    case "custom":
    default:
      return Math.max(1, interval);
  }
}

/** Monthly equivalent using average calendar lengths (365.25 days a year). */
export function monthlyEquivalentMinor(amountMinor: number, frequency: RecurringFrequency, interval = 1): number {
  const stepDays = averageStepDays(frequency, interval);
  return Math.round((amountMinor * (365.25 / stepDays)) / 12);
}

export function yearlyEquivalentMinor(amountMinor: number, frequency: RecurringFrequency, interval = 1): number {
  const stepDays = averageStepDays(frequency, interval);
  return Math.round(amountMinor * (365.25 / stepDays));
}

export function describeFrequency(frequency: RecurringFrequency, interval = 1): string {
  switch (frequency) {
    case "weekly":
      return "Weekly";
    case "biweekly":
      return "Every 2 weeks";
    case "monthly":
      return "Monthly";
    case "bimonthly":
      return "Every 2 months";
    case "quarterly":
      return "Quarterly";
    case "yearly":
      return "Yearly";
    case "custom":
      return interval === 1 ? "Every day" : `Every ${interval} days`;
    default:
      return frequency;
  }
}

/**
 * Expands active recurring rules plus one-off reminders into dated calendar
 * events for the supplied range. Recorded payments are NOT generated here;
 * this is a read-only projection of the schedule.
 */
export function expandRecurringForCalendar(rules: RecurringPayment[], range: DateRange) {
  const events: { rule: RecurringPayment; date: string }[] = [];
  for (const rule of rules) {
    if (rule.status !== "active") continue;
    for (const date of occurrencesInRange(rule, range)) {
      // Skip occurrences already recorded in the past before nextDueDate.
      if (date < rule.nextDueDate) continue;
      events.push({ rule, date });
    }
  }
  return events;
}
