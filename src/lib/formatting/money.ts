import { CURRENCY_META } from "@/constants/currencies";
import type { CurrencyCode, NumberFormatPreference } from "@/types/domain";

export const MINOR_UNIT = 100;

/** Converts a major-unit amount (e.g. 12.5) to integer minor units (1250). */
export function toMinor(major: number): number {
  return Math.round((major + Number.EPSILON) * MINOR_UNIT);
}

/** Converts integer minor units back to a major-unit number for math/display. */
export function toMajor(minor: number): number {
  return minor / MINOR_UNIT;
}

/**
 * Parses free-form amount input. Accepts currency symbols, thousands
 * separators, and accounting-style parentheses for negatives.
 * Returns `null` when the text does not contain a finite number.
 */
export function parseAmountInput(raw: string): number | null {
  if (typeof raw !== "string") return null;
  let text = raw.trim();
  if (!text) return null;

  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }

  // Strip everything except digits, separators, and signs (normalise unicode minus).
  let work = text.replace(/[−–]/g, "-").replace(/[^\d.,+\-]/g, "");
  if (!/\d/.test(work)) return null;

  let sign = negative ? -1 : 1;
  if (work.startsWith("-")) {
    sign = -1;
    work = work.slice(1);
  } else if (work.startsWith("+")) {
    work = work.slice(1);
  }
  if (/[+\-]/.test(work)) return null; // signs only make sense at the start

  const lastComma = work.lastIndexOf(",");
  const lastDot = work.lastIndexOf(".");
  const lastSeparator = Math.max(lastComma, lastDot);
  let decimalChar: "." | "," | null = null;
  if (lastSeparator >= 0) {
    const char = work[lastSeparator] as "." | ",";
    const decimals = work.length - lastSeparator - 1;
    // A separator followed by one or two digits is a decimal mark, unless that
    // mark repeats ("1.2.3.4"), which means the input is malformed.
    if (decimals >= 1 && decimals <= 2) {
      const occurrences = work.split(char).length - 1;
      if (occurrences > 1) return null;
      decimalChar = char;
    }
  }

  let integerPart = work;
  let fractionPart = "";
  if (decimalChar) {
    const index = work.lastIndexOf(decimalChar);
    integerPart = work.slice(0, index);
    fractionPart = work.slice(index + 1);
  }
  integerPart = integerPart.replace(/[.,]/g, "") || "0";
  if (!/^\d+$/.test(integerPart) || !/^\d*$/.test(fractionPart)) return null;

  const value = Number(`${integerPart}.${fractionPart || "0"}`);
  if (!Number.isFinite(value)) return null;
  const minor = Math.round((value + Number.EPSILON) * MINOR_UNIT);
  return sign < 0 ? -minor : minor;
}

export interface FormatMoneyOptions {
  locale?: string;
  numberFormat?: NumberFormatPreference;
  /** Hide ".00" when the amount is a whole major unit. Defaults to true. */
  trimZeroDecimals?: boolean;
  signDisplay?: "auto" | "always" | "never" | "exceptZero";
  /** Force an explicit sign prefix for negative values ("auto" already does). */
  currency?: CurrencyCode;
}

function groupingLocale(locale: string, numberFormat: NumberFormatPreference): string {
  const [language] = locale.split("-");
  const region = numberFormat === "indian" ? "IN" : "US";
  return `${language || "en"}-${region}`;
}

/**
 * Formats integer minor units as localized currency. Indian grouping
 * (1,20,000) and Western grouping (120,000) are both supported regardless of
 * the display language.
 */
export function formatMinor(
  minor: number,
  currency: CurrencyCode,
  options: FormatMoneyOptions = {},
): string {
  const { locale = "en-BD", numberFormat, trimZeroDecimals = true, signDisplay = "auto" } = options;
  const format = numberFormat ?? CURRENCY_META[currency]?.defaultNumberFormat ?? "western";
  try {
    const formatter = new Intl.NumberFormat(groupingLocale(locale, format), {
      style: "currency",
      currency,
      // narrowSymbol renders CAD/AUD as a bare "$", so those keep their prefix.
      currencyDisplay: currency === "CAD" || currency === "AUD" ? "symbol" : "narrowSymbol",
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
      signDisplay,
    });
    if (trimZeroDecimals) return formatter.format(minor / MINOR_UNIT);
    return new Intl.NumberFormat(groupingLocale(locale, format), {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      signDisplay,
    }).format(minor / MINOR_UNIT);
  } catch {
    const meta = CURRENCY_META[currency];
    const major = (minor / MINOR_UNIT).toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
    return `${meta?.symbol ?? currency} ${major}`;
  }
}

/** Compact major-unit formatting for chart axes, e.g. ৳1.2L or $12K. */
export function formatCompactMinor(
  minor: number,
  currency: CurrencyCode,
  options: Pick<FormatMoneyOptions, "locale" | "numberFormat"> = {},
): string {
  const { locale = "en-BD", numberFormat } = options;
  const format = numberFormat ?? CURRENCY_META[currency]?.defaultNumberFormat ?? "western";
  try {
    return new Intl.NumberFormat(groupingLocale(locale, format), {
      style: "currency",
      currency,
      currencyDisplay: currency === "CAD" || currency === "AUD" ? "symbol" : "narrowSymbol",
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(minor / MINOR_UNIT);
  } catch {
    return `${currency} ${Math.round(minor / MINOR_UNIT)}`;
  }
}

/** Formats a plain number with the chosen grouping style. */
export function formatNumber(
  value: number,
  options: { locale?: string; numberFormat?: NumberFormatPreference; maximumFractionDigits?: number } = {},
): string {
  const { locale = "en-BD", numberFormat = "indian", maximumFractionDigits = 1 } = options;
  try {
    return new Intl.NumberFormat(groupingLocale(locale, numberFormat), {
      maximumFractionDigits,
    }).format(value);
  } catch {
    return String(value);
  }
}

/** Formats a ratio (0.42 -> "42%") or a pre-scaled percentage when `isPercent` is true. */
export function formatPercent(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toFixed(digits)}%`;
}

/** Currency symbol for inline input prefixes and compact labels. */
export function currencySymbol(currency: CurrencyCode): string {
  return CURRENCY_META[currency]?.symbol ?? currency;
}

/** Splits minor units into whole and fractional text for custom displays. */
export function minorParts(minor: number): { whole: string; fraction: string } {
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / MINOR_UNIT);
  const fraction = String(abs % MINOR_UNIT).padStart(2, "0");
  return { whole: whole.toLocaleString("en-US"), fraction };
}
