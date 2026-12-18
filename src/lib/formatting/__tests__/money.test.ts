import { describe, expect, it } from "vitest";
import {
  formatCompactMinor,
  formatMinor,
  formatPercent,
  parseAmountInput,
  toMajor,
  toMinor,
} from "@/lib/formatting/money";

describe("minor-unit conversion", () => {
  it("converts major units to integer minor units without float drift", () => {
    expect(toMinor(12.5)).toBe(1250);
    expect(toMinor(19.99)).toBe(1999);
    expect(toMinor(0.1 + 0.2)).toBe(30);
    expect(Number.isInteger(toMinor(1234.567))).toBe(true);
  });

  it("converts back to major units", () => {
    expect(toMajor(1250)).toBe(12.5);
  });
});

describe("parseAmountInput", () => {
  it.each([
    ["1250", 125000],
    ["1,250.50", 125050],
    ["1,250", 125000],
    ["৳2,500", 250000],
    ["$19.99", 1999],
    ["12.5", 1250],
    ["-420", -42000],
    ["(1,200.25)", -120025],
    ["1.234,56", 123456],
    ["  75  ", 7500],
  ])("parses %s", (input, expected) => {
    expect(parseAmountInput(input)).toBe(expected);
  });

  it.each(["", "   ", "abc", "৳", "--", "1.2.3.4"])("rejects %j", (input) => {
    expect(parseAmountInput(input)).toBeNull();
  });
});

describe("formatMinor", () => {
  it("uses Indian grouping for BDT by default", () => {
    expect(formatMinor(12_000_000, "BDT", { locale: "en-BD" })).toBe("৳1,20,000");
  });

  it("supports Western grouping for the same currency", () => {
    expect(formatMinor(12_000_000, "BDT", { locale: "en-BD", numberFormat: "western" })).toBe("৳120,000");
  });

  it("hides zero decimals but keeps real paisa", () => {
    expect(formatMinor(100, "USD", { locale: "en-US" })).toBe("$1");
    expect(formatMinor(123_456, "USD", { locale: "en-US" })).toBe("$1,234.56");
  });

  it("keeps CAD and AUD distinguishable from USD", () => {
    expect(formatMinor(100_000, "CAD", { locale: "en-US" })).toBe("CA$1,000");
    expect(formatMinor(100_000, "AUD", { locale: "en-US" })).toBe("A$1,000");
    expect(formatMinor(100_000, "USD", { locale: "en-US" })).toBe("$1,000");
  });

  it("formats negative values and explicit signs", () => {
    expect(formatMinor(-500_00, "USD", { locale: "en-US" })).toBe("-$500");
    expect(formatMinor(500_00, "USD", { locale: "en-US", signDisplay: "always" })).toBe("+$500");
  });
});

describe("formatCompactMinor and helpers", () => {
  it("formats compact chart values", () => {
    expect(formatCompactMinor(12_000_000, "BDT", { locale: "en-IN", numberFormat: "indian" })).toBe("৳1.2L");
    expect(formatCompactMinor(12_000_000, "USD", { locale: "en-US", numberFormat: "western" })).toBe("$120K");
  });

  it("renders percents with a safe dash fallback", () => {
    expect(formatPercent(42.4)).toBe("42%");
    expect(formatPercent(12.345, 1)).toBe("12.3%");
    expect(formatPercent(null)).toBe("—");
    expect(formatPercent(Number.NaN)).toBe("—");
  });
});
