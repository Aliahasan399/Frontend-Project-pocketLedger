import {
  differenceInCalendarDays,
  endOfMonth,
  format,
  isValid,
  parseISO,
  startOfMonth,
  startOfYear,
  subDays,
  subMonths,
} from "date-fns";
import { toIsoDate } from "@/lib/formatting/date";

export const PERIOD_PRESETS = [
  "this-month",
  "last-month",
  "last-30-days",
  "last-3-months",
  "this-year",
  "all-time",
  "custom",
] as const;

export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export interface DateRange {
  start: string;
  end: string;
}

export interface ResolvedPeriod extends DateRange {
  preset: PeriodPreset;
  label: string;
  previous: DateRange;
  hasComparablePrevious: boolean;
  /** Inclusive day count. */
  days: number;
}

export const PERIOD_LABELS: Record<PeriodPreset, string> = {
  "this-month": "This month",
  "last-month": "Last month",
  "last-30-days": "Last 30 days",
  "last-3-months": "Last 3 months",
  "this-year": "This year",
  "all-time": "All time",
  custom: "Custom range",
};

function inclusiveDays(range: DateRange): number {
  return differenceInCalendarDays(parseISO(range.end), parseISO(range.start)) + 1;
}

/** The equally long range that ends the day before `range` starts. */
export function precedingRange(range: DateRange): DateRange {
  const days = Math.max(1, inclusiveDays(range));
  const end = subDays(parseISO(range.start), 1);
  const start = subDays(end, days - 1);
  return { start: toIsoDate(start), end: toIsoDate(end) };
}

/**
 * Resolves a reporting preset into concrete calendar boundaries. Comparisons
 * always use an equivalent-length previous window (previous calendar month
 * for month presets) so growth figures are not distorted by partial months.
 */
export function resolvePeriod(
  preset: PeriodPreset,
  custom?: Partial<DateRange>,
  now: Date = new Date(),
): ResolvedPeriod {
  const today = toIsoDate(now);

  switch (preset) {
    case "this-month": {
      const start = toIsoDate(startOfMonth(now));
      const end = toIsoDate(endOfMonth(now));
      const previousStart = toIsoDate(startOfMonth(subMonths(now, 1)));
      const previousEnd = toIsoDate(endOfMonth(subMonths(now, 1)));
      return finish(preset, { start, end }, { start: previousStart, end: previousEnd }, true);
    }
    case "last-month": {
      const last = subMonths(now, 1);
      const before = subMonths(now, 2);
      return finish(
        preset,
        { start: toIsoDate(startOfMonth(last)), end: toIsoDate(endOfMonth(last)) },
        { start: toIsoDate(startOfMonth(before)), end: toIsoDate(endOfMonth(before)) },
        true,
      );
    }
    case "last-30-days": {
      const range = { start: toIsoDate(subDays(now, 29)), end: today };
      return finish(preset, range, precedingRange(range), true);
    }
    case "last-3-months": {
      const range = { start: toIsoDate(subMonths(now, 3)), end: today };
      return finish(preset, range, precedingRange(range), true);
    }
    case "this-year": {
      const range = { start: toIsoDate(startOfYear(now)), end: today };
      const previousStart = startOfYear(subDays(startOfYear(now), 1));
      const previousEnd = new Date(previousStart);
      previousEnd.setMonth(now.getMonth(), Math.min(now.getDate(), 28));
      return finish(
        preset,
        range,
        { start: toIsoDate(previousStart), end: toIsoDate(previousEnd) },
        true,
      );
    }
    case "all-time": {
      const range = { start: "1970-01-01", end: today };
      return finish(preset, range, { start: range.end, end: range.end }, false);
    }
    case "custom":
    default: {
      const end = custom?.end && isValid(parseISO(custom.end)) ? custom.end : today;
      const start =
        custom?.start && isValid(parseISO(custom.start)) ? custom.start : toIsoDate(subDays(now, 29));
      const ordered = start <= end ? { start, end } : { start: end, end: start };
      return finish("custom", ordered, precedingRange(ordered), true);
    }
  }
}

function finish(
  preset: PeriodPreset,
  range: DateRange,
  previous: DateRange,
  hasComparablePrevious: boolean,
): ResolvedPeriod {
  const label =
    preset === "custom"
      ? `${format(parseISO(range.start), "d MMM yyyy")} – ${format(parseISO(range.end), "d MMM yyyy")}`
      : PERIOD_LABELS[preset];
  return {
    preset,
    label,
    start: range.start,
    end: range.end,
    previous,
    hasComparablePrevious,
    days: inclusiveDays(range),
  };
}

/** Month boundaries formatted for display, e.g. "December 2026". */
export function monthRangeLabel(now: Date = new Date()): string {
  return format(now, "MMMM yyyy");
}
