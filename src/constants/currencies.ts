import type { CurrencyCode, DateFormatPreference, LocaleOption } from "@/types/ui";

export interface CurrencyMeta {
  code: CurrencyCode;
  name: string;
  symbol: string;
  decimals: 2;
  /** Default number grouping style that feels native for the currency. */
  defaultNumberFormat: "indian" | "western";
}

export const CURRENCY_META: Record<CurrencyCode, CurrencyMeta> = {
  BDT: { code: "BDT", name: "Bangladeshi Taka", symbol: "৳", decimals: 2, defaultNumberFormat: "indian" },
  USD: { code: "USD", name: "US Dollar", symbol: "$", decimals: 2, defaultNumberFormat: "western" },
  EUR: { code: "EUR", name: "Euro", symbol: "€", decimals: 2, defaultNumberFormat: "western" },
  GBP: { code: "GBP", name: "British Pound", symbol: "£", decimals: 2, defaultNumberFormat: "western" },
  INR: { code: "INR", name: "Indian Rupee", symbol: "₹", decimals: 2, defaultNumberFormat: "indian" },
  CAD: { code: "CAD", name: "Canadian Dollar", symbol: "CA$", decimals: 2, defaultNumberFormat: "western" },
  AUD: { code: "AUD", name: "Australian Dollar", symbol: "A$", decimals: 2, defaultNumberFormat: "western" },
};

export const LOCALE_OPTIONS: LocaleOption[] = [
  { value: "en-BD", label: "English (Bangladesh)" },
  { value: "en-US", label: "English (United States)" },
  { value: "en-GB", label: "English (United Kingdom)" },
  { value: "en-IN", label: "English (India)" },
  { value: "en-CA", label: "English (Canada)" },
  { value: "en-AU", label: "English (Australia)" },
  { value: "de-DE", label: "Deutsch (Deutschland)" },
  { value: "bn-BD", label: "বাংলা (বাংলাদেশ)" },
];

export const DATE_FORMAT_OPTIONS: { value: DateFormatPreference; label: string; example: string }[] = [
  { value: "dd/MM/yyyy", label: "Day first", example: "31/01/2026" },
  { value: "MM/dd/yyyy", label: "Month first", example: "01/31/2026" },
  { value: "yyyy-MM-dd", label: "ISO 8601", example: "2026-01-31" },
  { value: "d MMM yyyy", label: "Editorial", example: "31 Jan 2026" },
];

export const FIRST_DAY_OPTIONS: { value: 0 | 1 | 6; label: string }[] = [
  { value: 0, label: "Sunday" },
  { value: 1, label: "Monday" },
  { value: 6, label: "Saturday" },
];
