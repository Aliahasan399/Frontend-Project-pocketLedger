import { getDb } from "@/lib/db/database";
import { recurringPaymentSchema, transactionSchema } from "@/lib/db/schemas";
import { DomainError } from "@/lib/errors";
import { newId, nowIso } from "@/lib/utils";
import { todayIso } from "@/lib/formatting/date";
import { advanceDueDate, firstOccurrenceOnOrAfter } from "@/lib/calculations/recurring";
import type {
  CurrencyCode,
  PaymentType,
  RecurringFrequency,
  RecurringPayment,
  RecurringStatus,
  Transaction,
} from "@/types/domain";
import { assertValid } from "@/lib/repositories/validation";

export interface RecurringInput {
  name: string;
  amountMinor: number;
  currency: CurrencyCode;
  type: PaymentType;
  categoryId: string | null;
  accountId: string;
  frequency: RecurringFrequency;
  interval: number;
  startDate: string;
  endDate?: string | null;
  status: RecurringStatus;
  reminderDaysBefore: number;
  notes: string;
}

async function validateRecurringInput(input: RecurringInput): Promise<void> {
  const db = getDb();
  const account = await db.accounts.get(input.accountId);
  if (!account) throw new DomainError("NOT_FOUND", "The selected account does not exist.");
  if (input.categoryId) {
    const category = await db.categories.get(input.categoryId);
    if (!category) throw new DomainError("NOT_FOUND", "The selected category does not exist.");
    const expected = input.type === "income" ? "income" : "expense";
    if (category.type !== expected) {
      throw new DomainError("VALIDATION_FAILED", "Category type does not match the payment type.");
    }
  }
  if (input.endDate && input.endDate < input.startDate) {
    throw new DomainError("VALIDATION_FAILED", "End date must be on or after the start date.");
  }
  if (input.frequency === "custom" && (!Number.isInteger(input.interval) || input.interval < 1)) {
    throw new DomainError("VALIDATION_FAILED", "Enter how many days between payments (at least 1).");
  }
}

/**
 * The stored nextDueDate is the first scheduled occurrence on or after today.
 * A schedule that already ended is kept as-is but marked cancelled.
 */
function resolveNextDueDate(input: RecurringInput, today: string): { nextDueDate: string; status: RecurringStatus } {
  const candidate = firstOccurrenceOnOrAfter(input, today);
  if (candidate) return { nextDueDate: candidate, status: input.status === "cancelled" ? "active" : input.status };
  // All occurrences are in the past: anchor the next due date to the start so nothing is lost.
  return { nextDueDate: input.endDate && input.endDate < today ? (input.endDate ?? input.startDate) : input.startDate, status: "cancelled" };
}

export async function createRecurringPayment(input: RecurringInput): Promise<RecurringPayment> {
  const db = getDb();
  await validateRecurringInput(input);
  const timestamp = nowIso();
  const today = todayIso();
  const { nextDueDate, status } = resolveNextDueDate(input, today);
  const record = assertValid(recurringPaymentSchema, {
    id: newId("rec"),
    ...input,
    interval: input.frequency === "custom" ? input.interval : 1,
    endDate: input.endDate ?? null,
    nextDueDate,
    status,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  await db.recurringPayments.add(record);
  return record;
}

export async function updateRecurringPayment(id: string, input: RecurringInput): Promise<RecurringPayment> {
  const db = getDb();
  const current = await db.recurringPayments.get(id);
  if (!current) throw new DomainError("NOT_FOUND", "That recurring payment no longer exists.");
  await validateRecurringInput(input);
  const today = todayIso();
  const scheduleChanged =
    current.startDate !== input.startDate ||
    current.frequency !== input.frequency ||
    current.interval !== input.interval ||
    (current.endDate ?? null) !== (input.endDate ?? null);

  let nextDueDate = current.nextDueDate;
  let status = input.status;
  if (scheduleChanged || input.status === "paused" || input.status === "cancelled") {
    const resolved = resolveNextDueDate(input, today);
    nextDueDate = resolved.nextDueDate;
    status = input.status === "cancelled" ? "cancelled" : input.status === "paused" ? "paused" : resolved.status;
  } else if (current.status === "paused" && input.status === "active") {
    nextDueDate = firstOccurrenceOnOrAfter(input, today) ?? nextDueDate;
  } else if (current.status === "cancelled" && input.status === "active") {
    const resolved = resolveNextDueDate(input, today);
    nextDueDate = resolved.nextDueDate;
    status = resolved.status;
  }

  const record = assertValid(recurringPaymentSchema, {
    ...current,
    ...input,
    interval: input.frequency === "custom" ? input.interval : 1,
    endDate: input.endDate ?? null,
    nextDueDate,
    status,
    id,
    createdAt: current.createdAt,
    updatedAt: nowIso(),
  });
  await db.recurringPayments.put(record);
  return record;
}

export async function setRecurringStatus(id: string, status: RecurringStatus): Promise<RecurringPayment> {
  const db = getDb();
  const current = await db.recurringPayments.get(id);
  if (!current) throw new DomainError("NOT_FOUND", "That recurring payment no longer exists.");
  let nextDueDate = current.nextDueDate;

  if (status === "active") {
    const upcoming = firstOccurrenceOnOrAfter(current, todayIso());
    if (!upcoming) {
      throw new DomainError("INVALID_STATE", "This schedule has ended. Edit its end date to reactivate it.");
    }
    nextDueDate = upcoming;
  }
  const next: RecurringPayment = { ...current, status, nextDueDate, updatedAt: nowIso() };
  await db.recurringPayments.put(next);
  return next;
}

export async function deleteRecurringPayment(id: string): Promise<void> {
  const db = getDb();
  await db.transaction("rw", db.recurringPayments, db.transactions, async () => {
    // Keep historical transactions but detach them from the deleted schedule.
    const linked = await db.transactions.where("recurringRuleId").equals(id).toArray();
    if (linked.length > 0) {
      await db.transactions.bulkPut(linked.map((tx) => ({ ...tx, recurringRuleId: null })));
    }
    await db.recurringPayments.delete(id);
  });
}

/**
 * Records one real transaction for a due payment and moves the schedule to
 * the next occurrence strictly after the recorded date. Rendering a page can
 * never trigger this: it only runs from an explicit user action, and refuses
 * to record the same schedule on the same date twice.
 */
export async function recordRecurringPayment(
  ruleId: string,
  options: { date?: string; accountId?: string; amountMinor?: number } = {},
): Promise<{ rule: RecurringPayment; transaction: Transaction }> {
  const db = getDb();
  const today = todayIso();
  const date = options.date ?? today;

  return db.transaction("rw", db.recurringPayments, db.transactions, db.accounts, async () => {
    const rule = await db.recurringPayments.get(ruleId);
    if (!rule) throw new DomainError("NOT_FOUND", "That recurring payment no longer exists.");
    if (rule.status === "cancelled") {
      throw new DomainError("INVALID_STATE", "Cancelled schedules cannot record payments. Reactivate it first.");
    }
    if (options.date && options.date < rule.startDate) {
      throw new DomainError("VALIDATION_FAILED", "The payment date cannot be before the schedule's start date.");
    }

    const existing = await db.transactions.where("recurringRuleId").equals(ruleId).toArray();
    if (existing.some((tx) => tx.date === date)) {
      throw new DomainError("INVALID_STATE", "This payment is already recorded for that date.");
    }

    const accountId = options.accountId ?? rule.accountId;
    const account = await db.accounts.get(accountId);
    if (!account) throw new DomainError("NOT_FOUND", "The selected account does not exist.");
    if (account.archived) throw new DomainError("INVALID_STATE", "Choose an active account to record this payment.");

    const timestamp = nowIso();
    const amountMinor = options.amountMinor ?? rule.amountMinor;
    const transaction = assertValid(transactionSchema, {
      id: newId("txn"),
      description: rule.name,
      merchant: rule.name,
      amountMinor,
      currency: rule.currency,
      type: rule.type,
      categoryId: rule.categoryId,
      accountId,
      transferAccountId: null,
      transferAmountMinor: null,
      date,
      notes: `Recorded from the recurring schedule “${rule.name}”.`,
      tags: ["recurring"],
      source: "recurring",
      recurringRuleId: rule.id,
      importBatchId: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    });

    // Recording early settles the upcoming occurrence, so advancing is based
    // on whichever is later: the payment date or the due date it satisfies.
    const settledThrough = date > rule.nextDueDate ? date : rule.nextDueDate;
    const nextDue = advanceDueDate(rule, settledThrough);
    const nextRule: RecurringPayment = {
      ...rule,
      nextDueDate: nextDue ?? rule.nextDueDate,
      status: nextDue ? rule.status : "cancelled",
      updatedAt: timestamp,
    };
    const validNext = assertValid(recurringPaymentSchema, nextRule);

    await db.transactions.add(transaction);
    await db.recurringPayments.put(validNext);
    return { rule: validNext, transaction };
  });
}
