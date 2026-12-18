import { format, isValid, parse, parseISO } from "date-fns";
import type { DateFormatPreference } from "@/types/domain";

export const ISO_DATE_FORMAT = "yyyy-MM-dd";

/** Local calendar date as YYYY-MM-DD, avoiding the UTC shift of toISOString(). */
export function toIsoDate(date: Date): string {
  return format(date, ISO_DATE_FORMAT);
}

export function todayIso(): string {
  return toIsoDate(new Date());
}

export function fromIsoDate(value: string): Date {
  return parseISO(value);
}

export function formatDisplayDate(value: string | Date, preference: DateFormatPreference): string {
  const date = typeof value === "string" ? parseISO(value) : value;
  if (!isValid(date)) return "—";
  switch (preference) {
    case "dd/MM/yyyy":
      return format(date, "dd/MM/yyyy");
    case "MM/dd/yyyy":
      return format(date, "MM/dd/yyyy");
    case "yyyy-MM-dd":
      return format(date, "yyyy-MM-dd");
    case "d MMM yyyy":
    default:
      return format(date, "d MMM yyyy");
  }
}

/** "Friday, 18 December 2026" style date for headers and empty states. */
export function formatLongDate(value: string | Date): string {
  const date = typeof value === "string" ? parseISO(value) : value;
  if (!isValid(date)) return "—";
  return format(date, "EEEE, d MMMM yyyy");
}

export function formatShortDate(value: string | Date): string {
  const date = typeof value === "string" ? parseISO(value) : value;
  if (!isValid(date)) return "—";
  return format(date, "d MMM");
}

export function formatMonthLabel(value: string | Date): string {
  const date = typeof value === "string" ? parseISO(value) : value;
  if (!isValid(date)) return "—";
  return format(date, "MMM yyyy");
}

/** Parses an arbitrary user-entered date string into an ISO calendar date. */
export function normalizeDateInput(value: string): string | null {
  const parsed = parse(value.trim(), "yyyy-MM-dd", new Date());
  return isValid(parsed) ? format(parsed, ISO_DATE_FORMAT) : null;
}

export function daysBetween(from: string, to: string): number {
  const start = parseISO(from).getTime();
  const end = parseISO(to).getTime();
  return Math.round((end - start) / 86_400_000);
}

export function relativeTimeFromNow(isoTimestamp: string, now: Date = new Date()): string {
  const then = new Date(isoTimestamp);
  const diffSeconds = Math.round((now.getTime() - then.getTime()) / 1000);
  if (!Number.isFinite(diffSeconds)) return "";
  if (diffSeconds < 60) return "just now";
  const minutes = Math.round(diffSeconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return format(then, "d MMM yyyy");
}
