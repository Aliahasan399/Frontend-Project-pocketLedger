import type { CurrencyCode, CurrencyExchangeRate } from "@/types/domain";

export type Converter = (amountMinor: number, from: CurrencyCode, to: CurrencyCode) => number | null;

export interface ConversionContext {
  baseCurrency: CurrencyCode;
  convert: Converter;
  /** Converts to the reporting base currency; `null` when no rate exists. */
  toBase: (amountMinor: number, from: CurrencyCode) => number | null;
}

/**
 * Builds a converter from manually configured exchange rates. Rates are never
 * fetched or invented: if no direct, inverse, or base-cross rate exists the
 * conversion returns `null` so callers can show amounts separately instead of
 * silently adding mismatched currencies.
 */
export function buildConverter(rates: CurrencyExchangeRate[]): Converter {
  const table = new Map<string, number>();
  for (const entry of rates) {
    if (!Number.isFinite(entry.rate) || entry.rate <= 0) continue;
    if (entry.baseCurrency === entry.targetCurrency) continue;
    const existing = table.get(`${entry.baseCurrency}>${entry.targetCurrency}`);
    // Later effective dates win when duplicates exist.
    if (existing === undefined) {
      table.set(`${entry.baseCurrency}>${entry.targetCurrency}`, entry.rate);
      table.set(`${entry.targetCurrency}>${entry.baseCurrency}`, 1 / entry.rate);
    } else {
      table.set(`${entry.baseCurrency}>${entry.targetCurrency}`, entry.rate);
      table.set(`${entry.targetCurrency}>${entry.baseCurrency}`, 1 / entry.rate);
    }
  }

  const convert: Converter = (amountMinor, from, to) => {
    if (from === to) return amountMinor;
    const direct = table.get(`${from}>${to}`);
    if (direct !== undefined) return Math.round(amountMinor * direct);
    return null;
  };

  return convert;
}

/** Converter that also tries a two-step cross through the base currency. */
export function buildCrossConverter(
  rates: CurrencyExchangeRate[],
  baseCurrency: CurrencyCode,
): Converter {
  const direct = buildConverter(rates);
  return (amountMinor, from, to) => {
    const one = direct(amountMinor, from, to);
    if (one !== null) return one;
    if (from !== baseCurrency && to !== baseCurrency) {
      const toBase = direct(amountMinor, from, baseCurrency);
      if (toBase === null) return null;
      return direct(toBase, baseCurrency, to);
    }
    return null;
  };
}

export function createConversionContext(
  rates: CurrencyExchangeRate[],
  baseCurrency: CurrencyCode,
): ConversionContext {
  const convert = buildCrossConverter(rates, baseCurrency);
  return {
    baseCurrency,
    convert,
    toBase: (amountMinor, from) => convert(amountMinor, from, baseCurrency),
  };
}

/** Finds the manual rate that converts one unit of `from` into `to`, if any. */
export function findRate(
  rates: CurrencyExchangeRate[],
  from: CurrencyCode,
  to: CurrencyCode,
): CurrencyExchangeRate | null {
  if (from === to) return null;
  const direct = rates.find((rate) => rate.baseCurrency === from && rate.targetCurrency === to);
  if (direct) return direct;
  const inverse = rates.find((rate) => rate.baseCurrency === to && rate.targetCurrency === from);
  if (inverse) {
    return {
      ...inverse,
      id: `${from}_${to}`,
      baseCurrency: from,
      targetCurrency: to,
      rate: 1 / inverse.rate,
    };
  }
  return null;
}
