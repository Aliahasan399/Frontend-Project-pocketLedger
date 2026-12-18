import { describe, expect, it } from "vitest";
import { precedingRange, resolvePeriod } from "@/lib/dates/periods";
import { formatDisplayDate, normalizeDateInput, toIsoDate } from "@/lib/formatting/date";

const MARCH_15 = new Date(2026, 2, 15, 12, 0, 0); // 15 March 2026, local time

describe("resolvePeriod", () => {
  it("resolves this month with the full previous month for comparison", () => {
    const period = resolvePeriod("this-month", undefined, MARCH_15);
    expect(period.start).toBe("2026-03-01");
    expect(period.end).toBe("2026-03-31");
    expect(period.previous).toEqual({ start: "2026-02-01", end: "2026-02-28" });
    expect(period.hasComparablePrevious).toBe(true);
  });

  it("resolves last month across a year boundary", () => {
    const period = resolvePeriod("last-month", undefined, new Date(2026, 0, 10));
    expect(period).toMatchObject({ start: "2025-12-01", end: "2025-12-31" });
    expect(period.previous).toEqual({ start: "2025-11-01", end: "2025-11-30" });
  });

  it("handles leap-year February", () => {
    const period = resolvePeriod("this-month", undefined, new Date(2028, 1, 10));
    expect(period.end).toBe("2028-02-29");
    expect(period.previous).toEqual({ start: "2028-01-01", end: "2028-01-31" });
  });

  it("uses the 30 days before today for last-30-days and an equal preceding window", () => {
    const period = resolvePeriod("last-30-days", undefined, MARCH_15);
    expect(period.start).toBe("2026-02-14");
    expect(period.end).toBe("2026-03-15");
    expect(period.days).toBe(30);
    expect(period.previous).toEqual({ start: "2026-01-15", end: "2026-02-13" });
  });

  it("resolves this year from 1 January to today with the same window last year", () => {
    const period = resolvePeriod("this-year", undefined, MARCH_15);
    expect(period.start).toBe("2026-01-01");
    expect(period.end).toBe("2026-03-15");
    expect(period.previous.start).toBe("2025-01-01");
    expect(period.previous.end < "2025-03-20").toBe(true);
  });

  it("marks all-time as having no comparable previous window", () => {
    const period = resolvePeriod("all-time", undefined, MARCH_15);
    expect(period.start).toBe("1970-01-01");
    expect(period.end).toBe("2026-03-15");
    expect(period.hasComparablePrevious).toBe(false);
  });

  it("normalizes reversed custom ranges and requires comparable previous days", () => {
    const period = resolvePeriod("custom", { start: "2026-03-10", end: "2026-03-01" }, MARCH_15);
    expect(period.start).toBe("2026-03-01");
    expect(period.end).toBe("2026-03-10");
    expect(period.previous).toEqual({ start: "2026-02-19", end: "2026-02-28" });
  });

  it("falls back to a 30-day window for incomplete custom input", () => {
    const period = resolvePeriod("custom", {}, MARCH_15);
    expect(period.end).toBe("2026-03-15");
    expect(period.start).toBe("2026-02-14");
  });
});

describe("precedingRange", () => {
  it("returns an equal-length range ending the day before", () => {
    expect(precedingRange({ start: "2026-03-01", end: "2026-03-31" })).toEqual({
      start: "2026-01-29",
      end: "2026-02-28",
    });
  });
});

describe("date formatting helpers", () => {
  it("formats dates according to the preference", () => {
    expect(formatDisplayDate("2026-03-05", "dd/MM/yyyy")).toBe("05/03/2026");
    expect(formatDisplayDate("2026-03-05", "MM/dd/yyyy")).toBe("03/05/2026");
    expect(formatDisplayDate("2026-03-05", "yyyy-MM-dd")).toBe("2026-03-05");
    expect(formatDisplayDate("2026-03-05", "d MMM yyyy")).toBe("5 Mar 2026");
    expect(formatDisplayDate("not-a-date", "d MMM yyyy")).toBe("—");
  });

  it("formats local dates without a UTC shift", () => {
    const lateEvening = new Date(2026, 11, 31, 23, 30);
    expect(toIsoDate(lateEvening)).toBe("2026-12-31");
  });

  it("validates ISO date input strictly", () => {
    expect(normalizeDateInput("2026-02-28")).toBe("2026-02-28");
    expect(normalizeDateInput("2026-02-30")).toBeNull();
    expect(normalizeDateInput("31/01/2026")).toBeNull();
  });
});
