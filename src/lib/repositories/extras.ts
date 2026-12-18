import { getDb } from "@/lib/db/database";
import { exchangeRateSchema, reminderSchema } from "@/lib/db/schemas";
import { DomainError } from "@/lib/errors";
import { newId, nowIso } from "@/lib/utils";
import type { CalendarReminder, CurrencyCode, CurrencyExchangeRate } from "@/types/domain";
import { assertValid } from "@/lib/repositories/validation";

export interface ExchangeRateInput {
  baseCurrency: CurrencyCode;
  targetCurrency: CurrencyCode;
  rate: number;
  effectiveDate: string;
}

/** Stores a user-entered manual rate. One rate per currency pair is kept. */
export async function upsertExchangeRate(input: ExchangeRateInput): Promise<CurrencyExchangeRate> {
  const db = getDb();
  if (input.baseCurrency === input.targetCurrency) {
    throw new DomainError("VALIDATION_FAILED", "Choose two different currencies for an exchange rate.");
  }
  if (!Number.isFinite(input.rate) || input.rate <= 0) {
    throw new DomainError("VALIDATION_FAILED", "Enter a rate greater than zero.");
  }
  const record = assertValid(exchangeRateSchema, {
    id: `${input.baseCurrency}_${input.targetCurrency}`,
    baseCurrency: input.baseCurrency,
    targetCurrency: input.targetCurrency,
    rate: input.rate,
    effectiveDate: input.effectiveDate,
    source: "manual",
  });
  await db.transaction("rw", db.exchangeRates, async () => {
    // Remove the inverse pair so the table never holds two conflicting rates.
    const inverse = `${input.targetCurrency}_${input.baseCurrency}`;
    if (await db.exchangeRates.get(inverse)) await db.exchangeRates.delete(inverse);
    await db.exchangeRates.put(record);
  });
  return record;
}

export async function deleteExchangeRate(id: string): Promise<void> {
  const db = getDb();
  await db.exchangeRates.delete(id);
}

export interface ReminderInput {
  title: string;
  date: string;
  notes?: string;
}

export async function createReminder(input: ReminderInput): Promise<CalendarReminder> {
  const db = getDb();
  const reminder = assertValid(reminderSchema, {
    id: newId("rem"),
    title: input.title,
    date: input.date,
    notes: input.notes ?? "",
    createdAt: nowIso(),
  });
  await db.reminders.add(reminder);
  return reminder;
}

export async function deleteReminder(id: string): Promise<void> {
  const db = getDb();
  await db.reminders.delete(id);
}
