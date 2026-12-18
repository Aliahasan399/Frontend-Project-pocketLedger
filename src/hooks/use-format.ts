"use client";

import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/lib/db/database";
import { createDefaultPreferences } from "@/lib/db/defaults";
import {
  currencySymbol,
  formatCompactMinor,
  formatMinor,
  formatNumber,
  type FormatMoneyOptions,
} from "@/lib/formatting/money";
import { formatDisplayDate, formatLongDate, formatShortDate } from "@/lib/formatting/date";
import type { UserPreferences } from "@/types/domain";

export interface Formatters {
  prefs: UserPreferences;
  formatMoney: (minor: number, currency?: UserPreferences["baseCurrency"], options?: Omit<FormatMoneyOptions, "locale" | "numberFormat">) => string;
  formatCompact: (minor: number, currency?: UserPreferences["baseCurrency"]) => string;
  formatDate: (value: string | Date) => string;
  formatLongDate: (value: string | Date) => string;
  formatShortDate: (value: string | Date) => string;
  formatNumber: (value: number, maximumFractionDigits?: number) => string;
  symbol: (currency?: UserPreferences["baseCurrency"]) => string;
}

/** Pure formatter factory so non-React helpers and tests can reuse it. */
export function makeFormatters(preferences?: Partial<UserPreferences>): Formatters {
  const defaults = createDefaultPreferences();
  const prefs: UserPreferences = { ...defaults, ...preferences, notifications: { ...defaults.notifications, ...(preferences?.notifications ?? {}) } };
  const localeOptions = { locale: prefs.locale, numberFormat: prefs.numberFormat };

  return {
    prefs,
    formatMoney: (minor, currency = prefs.baseCurrency, options = {}) =>
      formatMinor(minor, currency, { ...localeOptions, ...options }),
    formatCompact: (minor, currency = prefs.baseCurrency) => formatCompactMinor(minor, currency, localeOptions),
    formatDate: (value) => formatDisplayDate(value, prefs.dateFormat),
    formatLongDate: (value) => formatLongDate(value),
    formatShortDate: (value) => formatShortDate(value),
    formatNumber: (value, maximumFractionDigits = 1) =>
      formatNumber(value, { ...localeOptions, maximumFractionDigits }),
    symbol: (currency = prefs.baseCurrency) => currencySymbol(currency),
  };
}

/** Live formatters that update when regional preferences change. */
export function useFormatters(): Formatters {
  const preferences = useLiveQuery(() => getDb().preferences.get("default"), [], undefined);
  return useMemo(() => makeFormatters(preferences), [preferences]);
}
