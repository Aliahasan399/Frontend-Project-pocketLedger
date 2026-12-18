import { describe, expect, it } from "vitest";
import {
  advanceDueDate,
  classifyDueDate,
  describeFrequency,
  expandRecurringForCalendar,
  firstOccurrenceOnOrAfter,
  getUpcomingPayments,
  monthlyEquivalentMinor,
  occurrenceDate,
  occurrencesInRange,
  yearlyEquivalentMinor,
} from "@/lib/calculations/recurring";
import { makeRecurring } from "@/test/fixtures";

describe("occurrenceDate — anchored scheduling", () => {
  it("returns to the 31st after a short month instead of drifting", () => {
    const dates = [0, 1, 2, 3].map((index) => occurrenceDate("2026-01-31", "monthly", 1, index));
    expect(dates).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });

  it("handles leap-year February", () => {
    expect(occurrenceDate("2028-01-31", "monthly", 1, 1)).toBe("2028-02-29");
    expect(occurrenceDate("2028-02-29", "yearly", 1, 1)).toBe("2029-02-28");
  });

  it("supports every frequency", () => {
    expect(occurrenceDate("2026-03-02", "weekly", 1, 2)).toBe("2026-03-16");
    expect(occurrenceDate("2026-03-02", "biweekly", 1, 2)).toBe("2026-03-30");
    expect(occurrenceDate("2026-03-02", "bimonthly", 1, 3)).toBe("2026-09-02");
    expect(occurrenceDate("2026-03-02", "quarterly", 1, 2)).toBe("2026-09-02");
    expect(occurrenceDate("2026-03-02", "yearly", 1, 2)).toBe("2028-03-02");
    expect(occurrenceDate("2026-03-02", "custom", 10, 3)).toBe("2026-04-01");
  });
});

describe("firstOccurrenceOnOrAfter", () => {
  const schedule = { startDate: "2026-01-31", frequency: "monthly" as const, interval: 1, endDate: null };

  it("finds the next occurrence on or after a date", () => {
    expect(firstOccurrenceOnOrAfter(schedule, "2026-01-01")).toBe("2026-01-31");
    expect(firstOccurrenceOnOrAfter(schedule, "2026-02-28")).toBe("2026-02-28");
    expect(firstOccurrenceOnOrAfter(schedule, "2026-03-01")).toBe("2026-03-31");
    expect(firstOccurrenceOnOrAfter(schedule, "2026-12-01")).toBe("2026-12-31");
  });

  it("returns the start date when the reference is earlier", () => {
    expect(firstOccurrenceOnOrAfter(schedule, "2025-12-01")).toBe("2026-01-31");
  });

  it("returns null once the schedule has ended", () => {
    expect(firstOccurrenceOnOrAfter({ ...schedule, endDate: "2026-02-28" }, "2026-03-01")).toBeNull();
    expect(firstOccurrenceOnOrAfter({ ...schedule, endDate: "2026-02-28" }, "2026-02-01")).toBe("2026-02-28");
    expect(firstOccurrenceOnOrAfter({ ...schedule, endDate: "2025-12-31" }, "2026-01-01")).toBeNull();
  });

  it("works for weekly schedules", () => {
    const weekly = { startDate: "2026-03-02", frequency: "weekly" as const, interval: 1, endDate: null };
    expect(firstOccurrenceOnOrAfter(weekly, "2026-03-16")).toBe("2026-03-16");
    expect(firstOccurrenceOnOrAfter(weekly, "2026-03-17")).toBe("2026-03-23");
  });
});

describe("advanceDueDate", () => {
  const rule = makeRecurring({ startDate: "2026-01-31", frequency: "monthly", nextDueDate: "2026-02-28" });

  it("moves strictly after the recorded date and stays anchored", () => {
    expect(advanceDueDate(rule, "2026-02-28")).toBe("2026-03-31");
    expect(advanceDueDate(rule, "2026-03-31")).toBe("2026-04-30");
  });

  it("returns null when the next date is past the end date", () => {
    const ending = makeRecurring({ startDate: "2026-01-31", frequency: "monthly", endDate: "2026-03-31" });
    expect(advanceDueDate(ending, "2026-02-28")).toBe("2026-03-31");
    expect(advanceDueDate(ending, "2026-03-31")).toBeNull();
  });

  it("handles overdue payments recorded late without skipping unpaid periods", () => {
    expect(advanceDueDate(rule, "2026-02-01")).toBe("2026-02-28");
  });
});

describe("occurrencesInRange and calendar expansion", () => {
  const rule = makeRecurring({ startDate: "2026-01-15", frequency: "monthly", nextDueDate: "2026-03-15" });

  it("lists every scheduled date in a range", () => {
    expect(occurrencesInRange(rule, { start: "2026-02-01", end: "2026-04-30" })).toEqual([
      "2026-02-15",
      "2026-03-15",
      "2026-04-15",
    ]);
  });

  it("handles weekly ranges that start mid-cycle", () => {
    const weekly = makeRecurring({ startDate: "2026-03-02", frequency: "weekly" });
    expect(occurrencesInRange(weekly, { start: "2026-03-10", end: "2026-03-31" })).toEqual([
      "2026-03-16",
      "2026-03-23",
      "2026-03-30",
    ]);
  });

  it("skips already-recorded past dates when expanding for the calendar", () => {
    expect(expandRecurringForCalendar([rule], { start: "2026-02-01", end: "2026-04-30" }).map((event) => event.date)).toEqual([
      "2026-03-15",
      "2026-04-15",
    ]);
  });

  it("omits paused and cancelled schedules from the calendar", () => {
    expect(
      expandRecurringForCalendar(
        [
          { ...rule, id: "paused", status: "paused" },
          { ...rule, id: "cancelled", status: "cancelled" },
        ],
        { start: "2026-02-01", end: "2026-04-30" },
      ),
    ).toEqual([]);
  });
});

describe("monthly and yearly equivalents", () => {
  it("annualises weekly billing with 52.18 weeks per year", () => {
    expect(yearlyEquivalentMinor(700_00, "weekly")).toBe(3_652_500);
    expect(monthlyEquivalentMinor(700_00, "weekly")).toBe(304_375);
  });

  it("handles biweekly, monthly, bimonthly, quarterly, and yearly", () => {
    // 365.25 ÷ 14 = 26.09 fortnightly payments a year → 2.174 payments a month.
    expect(monthlyEquivalentMinor(1000_00, "biweekly")).toBe(217_411);
    expect(monthlyEquivalentMinor(800_00, "monthly")).toBe(800_00);
    expect(monthlyEquivalentMinor(3000_00, "bimonthly")).toBe(1500_00);
    expect(monthlyEquivalentMinor(3000_00, "quarterly")).toBe(1000_00);
    expect(yearlyEquivalentMinor(3000_00, "quarterly")).toBe(12_000_00);
    expect(yearlyEquivalentMinor(5800_00, "yearly")).toBe(5800_00);
    expect(monthlyEquivalentMinor(5800_00, "yearly")).toBe(Math.round(5800_00 / 12));
  });

  it("estimates custom intervals from their day count", () => {
    expect(monthlyEquivalentMinor(100_00, "custom", 10)).toBe(30_438);
    expect(yearlyEquivalentMinor(100_00, "custom", 10)).toBe(365_250);
  });

  it("describes frequencies for humans", () => {
    expect(describeFrequency("weekly")).toBe("Weekly");
    expect(describeFrequency("biweekly")).toBe("Every 2 weeks");
    expect(describeFrequency("bimonthly")).toBe("Every 2 months");
    expect(describeFrequency("custom", 14)).toBe("Every 14 days");
  });
});

describe("upcoming payments", () => {
  const today = "2026-03-15";
  const rules = [
    makeRecurring({ id: "overdue", nextDueDate: "2026-03-10" }),
    makeRecurring({ id: "today", nextDueDate: "2026-03-15", reminderDaysBefore: 3 }),
    makeRecurring({ id: "soon", nextDueDate: "2026-03-20", reminderDaysBefore: 3 }),
    makeRecurring({ id: "later", nextDueDate: "2026-03-16", reminderDaysBefore: 5 }),
    makeRecurring({ id: "far", nextDueDate: "2026-04-30" }),
    makeRecurring({ id: "paused", nextDueDate: "2026-03-16", status: "paused" }),
    makeRecurring({ id: "ended", nextDueDate: "2026-03-16", endDate: "2026-03-14" }),
  ];

  it("classifies due dates relative to reminder settings", () => {
    expect(classifyDueDate("2026-03-14", today, 3)).toEqual({ daysUntil: -1, status: "overdue" });
    expect(classifyDueDate("2026-03-15", today, 3)).toEqual({ daysUntil: 0, status: "due-today" });
    expect(classifyDueDate("2026-03-18", today, 3)).toEqual({ daysUntil: 3, status: "due-soon" });
    expect(classifyDueDate("2026-03-22", today, 3)).toEqual({ daysUntil: 7, status: "upcoming" });
  });

  it("returns active payments in the horizon sorted by due date", () => {
    const upcoming = getUpcomingPayments(rules, today, 14);
    expect(upcoming.map((row) => row.rule.id)).toEqual(["overdue", "today", "later", "soon"]);
    expect(upcoming[0].status).toBe("overdue");
    expect(upcoming[1].status).toBe("due-today");
    expect(upcoming[2].status).toBe("due-soon"); // 1 day away and inside its own 5-day reminder window
    expect(upcoming[3].status).toBe("upcoming"); // 5 days away, outside its 3-day reminder window
  });

  it("always includes overdue payments even when the horizon is small", () => {
    const upcoming = getUpcomingPayments(rules, today, 0);
    expect(upcoming.map((row) => row.rule.id)).toEqual(["overdue", "today"]);
  });
});
