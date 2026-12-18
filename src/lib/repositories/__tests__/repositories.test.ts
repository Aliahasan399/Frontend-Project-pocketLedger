import "fake-indexeddb/auto";
import { addDays, addMonths, startOfMonth } from "date-fns";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db/database";
import { toIsoDate, todayIso } from "@/lib/formatting/date";
import { getCategoryUsage, createCategory, deleteCategory, updateCategory } from "@/lib/repositories/categories";
import { createAccount, deleteAccount, setAccountArchived, updateAccount } from "@/lib/repositories/accounts";
import {
  bulkSetCategory,
  createTransaction,
  deleteTransaction,
  duplicateTransaction,
  findLikelyDuplicate,
  restoreTransactions,
  updateTransaction,
} from "@/lib/repositories/transactions";
import { createBudget } from "@/lib/repositories/budgets";
import {
  createRecurringPayment,
  deleteRecurringPayment,
  recordRecurringPayment,
  setRecurringStatus,
  updateRecurringPayment,
} from "@/lib/repositories/recurring";
import { addContribution, createGoal, deleteContribution, updateGoal } from "@/lib/repositories/goals";
import { applyRuleToExisting, createRule } from "@/lib/repositories/rules";
import { clearDemoData, buildBackup, parseBackupText, resetAllData, restoreBackup } from "@/lib/repositories/backup";
import { getPreferences, ensureBaseCategories, updatePreferences } from "@/lib/repositories/preferences";
import { loadDemoScenario } from "@/lib/seed/load";
import { runImport } from "@/lib/csv/import-service";
import { detectDuplicates, normalizeRows } from "@/lib/csv/normalize";

async function resetWorkspace() {
  await resetAllData();
  await getPreferences();
  await ensureBaseCategories();
}

async function seedAccounts() {
  const bank = await createAccount({
    name: "Test Bank",
    type: "bank",
    currency: "BDT",
    openingBalanceMinor: 10_000_00,
    color: "#2F6F5E",
    icon: "landmark",
  });
  const cash = await createAccount({
    name: "Cash",
    type: "cash",
    currency: "BDT",
    openingBalanceMinor: 1_000_00,
    color: "#C27A1A",
    icon: "wallet",
  });
  return { bank, cash };
}

beforeEach(async () => {
  await resetWorkspace();
});

describe("preferences repository", () => {
  it("creates validated defaults and merges notification preferences", async () => {
    const initial = await getPreferences();
    expect(initial).toMatchObject({ baseCurrency: "BDT", onboardingCompleted: false, budgetWarningThreshold: 80 });
    const updated = await updatePreferences({
      displayName: "  Rumi  ",
      baseCurrency: "USD",
      notifications: { budgetWarnings: false },
    });
    expect(updated.displayName).toBe("Rumi");
    expect(updated.baseCurrency).toBe("USD");
    expect(updated.notifications.budgetWarnings).toBe(false);
    expect(updated.notifications.upcomingBills).toBe(true);
  });
});

describe("accounts repository", () => {
  it("refuses to delete accounts with history and suggests archiving", async () => {
    const { bank, cash } = await seedAccounts();
    await createTransaction({
      description: "Opening purchase",
      merchant: "Store",
      amountMinor: 5_000,
      currency: "BDT",
      type: "expense",
      categoryId: "cat-groceries",
      accountId: bank.id,
      date: todayIso(),
    });
    await expect(deleteAccount(bank.id)).rejects.toThrow(/Archive it instead/);
    await expect(deleteAccount(cash.id)).resolves.toBeUndefined();

    // Only one active account remains, so archiving it must be refused.
    await expect(setAccountArchived(bank.id, true)).rejects.toThrow(/at least one active account/i);
    const second = await seedAccounts();
    const archived = await setAccountArchived(second.bank.id, true);
    expect(archived.archived).toBe(true);
  });

  it("blocks currency changes once transactions exist", async () => {
    const { bank } = await seedAccounts();
    await createTransaction({
      description: "Lunch",
      merchant: "Cafe",
      amountMinor: 5_000,
      currency: "BDT",
      type: "expense",
      categoryId: "cat-food-dining",
      accountId: bank.id,
      date: todayIso(),
    });
    await expect(updateAccount(bank.id, { currency: "USD" })).rejects.toThrow(/no transactions yet/);
    await expect(updateAccount(bank.id, { name: "Renamed Bank" })).resolves.toMatchObject({ name: "Renamed Bank" });
  });
});

describe("transactions repository", () => {
  it("validates transfers and keeps them out of categories", async () => {
    const { bank, cash } = await seedAccounts();
    await expect(
      createTransaction({
        description: "Bad transfer",
        merchant: "Move",
        amountMinor: 10_000,
        currency: "BDT",
        type: "transfer",
        categoryId: null,
        accountId: bank.id,
        transferAccountId: bank.id,
        date: todayIso(),
      }),
    ).rejects.toThrow(/must be different/);

    await expect(
      createTransaction({
        description: "No destination",
        merchant: "Move",
        amountMinor: 10_000,
        currency: "BDT",
        type: "transfer",
        categoryId: null,
        accountId: bank.id,
        date: todayIso(),
      }),
    ).rejects.toThrow(/destination account/i);

    const transfer = await createTransaction({
      description: "Top up wallet",
      merchant: "Transfer",
      amountMinor: 50_000,
      currency: "BDT",
      type: "transfer",
      categoryId: null,
      accountId: bank.id,
      transferAccountId: cash.id,
      date: todayIso(),
    });
    expect(transfer).toMatchObject({ categoryId: null, transferAccountId: cash.id, transferAmountMinor: 50_000 });
  });

  it("supports create, update, duplicate, delete, undo, and likely-duplicate detection", async () => {
    const { bank } = await seedAccounts();
    const input = {
      description: "Team lunch",
      merchant: "Chillox",
      amountMinor: 120_000,
      currency: "BDT" as const,
      type: "expense" as const,
      categoryId: "cat-food-dining",
      accountId: bank.id,
      date: "2026-03-10",
      tags: ["Team Lunch", "team-lunch", "work"],
      notes: "Monthly team outing",
    };
    const created = await createTransaction(input);
    expect(created.tags).toEqual(["team-lunch", "work"]);
    expect(created.source).toBe("manual");
    expect((await findLikelyDuplicate(input))?.id).toBe(created.id);
    expect(await findLikelyDuplicate(input, created.id)).toBeNull();

    const updated = await updateTransaction(created.id, { ...input, amountMinor: 135_000, categoryId: "cat-other-expense" });
    expect(updated.amountMinor).toBe(135_000);
    expect(updated.categoryId).toBe("cat-other-expense");

    const copy = await duplicateTransaction(created.id);
    expect(copy.id).not.toBe(created.id);
    expect(copy.amountMinor).toBe(135_000);

    await deleteTransaction(created.id);
    expect(await getDb().transactions.get(created.id)).toBeUndefined();
    await restoreTransactions([created]);
    expect(await getDb().transactions.get(created.id)).toBeDefined();
  });

  it("bulk-categorizes only transactions whose direction matches the category", async () => {
    const { bank } = await seedAccounts();
    const expense = await createTransaction({
      description: "Groceries",
      merchant: "Shwapno",
      amountMinor: 90_000,
      currency: "BDT",
      type: "expense",
      categoryId: null,
      accountId: bank.id,
      date: todayIso(),
    });
    const income = await createTransaction({
      description: "Bonus",
      merchant: "Employer",
      amountMinor: 900_000,
      currency: "BDT",
      type: "income",
      categoryId: "cat-salary",
      accountId: bank.id,
      date: todayIso(),
    });
    const transfer = await createTransaction({
      description: "Move",
      merchant: "Transfer",
      amountMinor: 10_000,
      currency: "BDT",
      type: "transfer",
      categoryId: null,
      accountId: bank.id,
      transferAccountId: bank.id,
      date: todayIso(),
    }).catch(() => null);
    expect(transfer).toBeNull();

    const updated = await bulkSetCategory([expense.id, income.id], "cat-groceries");
    expect(updated).toBe(1);
    expect((await getDb().transactions.get(expense.id))?.categoryId).toBe("cat-groceries");
    expect((await getDb().transactions.get(income.id))?.categoryId).toBe("cat-salary");
  });
});

describe("categories repository", () => {
  it("prevents duplicate names and reassigns references before deleting", async () => {
    await expect(createCategory({ name: "food & dining", type: "expense", color: "#123456", icon: "utensils" })).rejects.toThrow(/already exists/);
    const custom = await createCategory({ name: "Coffee", type: "expense", color: "#8A6D3B", icon: "coffee" });
    await updateCategory(custom.id, { name: "Coffee & Tea" });

    const { bank } = await seedAccounts();
    await createTransaction({
      description: "Latte",
      merchant: "North End",
      amountMinor: 35_000,
      currency: "BDT",
      type: "expense",
      categoryId: custom.id,
      accountId: bank.id,
      date: todayIso(),
    });
    await createBudget({
      name: "Coffee budget",
      amountMinor: 200_000,
      currency: "BDT",
      categoryId: custom.id,
      period: "monthly",
      startDate: toIsoDate(startOfMonth(new Date())),
      warningThreshold: 80,
    });
    await createRule({
      name: "Coffee shops",
      field: "merchant",
      matchingType: "contains",
      matchingValue: "coffee",
      categoryId: custom.id,
      priority: 5,
      enabled: true,
    });

    const usage = await getCategoryUsage(custom.id);
    expect(usage).toMatchObject({ transactions: 1, budgets: 1, rules: 1, total: 3 });
    await expect(deleteCategory(custom.id)).rejects.toThrow(/Choose a replacement category/);
    await expect(deleteCategory(custom.id, "cat-salary")).rejects.toThrow(/same income\/expense type/);

    const result = await deleteCategory(custom.id, "cat-food-dining");
    expect(result).toEqual({ reassigned: 1 });
    const db = getDb();
    expect(await db.categories.get(custom.id)).toBeUndefined();
    expect((await db.transactions.toArray())[0].categoryId).toBe("cat-food-dining");
    expect((await db.budgets.toArray())[0].categoryId).toBe("cat-food-dining");
    expect((await db.categorizationRules.toArray()).find((rule) => rule.name === "Coffee shops")?.categoryId).toBe("cat-food-dining");
  });

  it("blocks changing type for a category in use", async () => {
    const { bank } = await seedAccounts();
    await createTransaction({
      description: "Snack",
      merchant: "Shop",
      amountMinor: 2_000,
      currency: "BDT",
      type: "expense",
      categoryId: "cat-other-expense",
      accountId: bank.id,
      date: todayIso(),
    });
    await expect(updateCategory("cat-other-expense", { type: "income" })).rejects.toThrow(/in use/);
  });
});

describe("recurring repository", () => {
  it("schedules new rules from today and records a payment exactly once per date", async () => {
    const { bank } = await seedAccounts();
    const rule = await createRecurringPayment({
      name: "Streaming plan",
      amountMinor: 800_00,
      currency: "BDT",
      type: "expense",
      categoryId: "cat-subscriptions",
      accountId: bank.id,
      frequency: "monthly",
      interval: 1,
      startDate: "2026-01-15",
      endDate: null,
      status: "active",
      reminderDaysBefore: 3,
      notes: "",
    });
    const today = todayIso();
    expect(rule.nextDueDate >= today).toBe(true);
    expect(rule.nextDueDate.endsWith("-15")).toBe(true);

    const first = await recordRecurringPayment(rule.id);
    expect(first.transaction).toMatchObject({
      type: "expense",
      amountMinor: 800_00,
      recurringRuleId: rule.id,
      source: "recurring",
      date: today,
    });
    expect(first.rule.nextDueDate).toBe(toIsoDate(addMonths(new Date(rule.nextDueDate), 1)));

    await expect(recordRecurringPayment(rule.id, { date: today })).rejects.toThrow(/already recorded/);

    await setRecurringStatus(rule.id, "paused");
    const paused = await setRecurringStatus(rule.id, "active");
    expect(paused.status).toBe("active");
    expect(paused.nextDueDate >= today).toBe(true);
  });

  it("recomputes the schedule when frequency changes and detaches history on delete", async () => {
    const { bank } = await seedAccounts();
    const rule = await createRecurringPayment({
      name: "Internet",
      amountMinor: 1200_00,
      currency: "BDT",
      type: "expense",
      categoryId: "cat-utilities",
      accountId: bank.id,
      frequency: "monthly",
      interval: 1,
      startDate: "2026-01-05",
      status: "active",
      reminderDaysBefore: 3,
      notes: "",
    });
    const updated = await updateRecurringPayment(rule.id, {
      name: rule.name,
      amountMinor: rule.amountMinor,
      currency: rule.currency,
      type: rule.type,
      categoryId: rule.categoryId,
      accountId: rule.accountId,
      frequency: "weekly",
      interval: 1,
      startDate: toIsoDate(addDays(new Date(), -20)),
      endDate: null,
      status: "active",
      reminderDaysBefore: 3,
      notes: "",
    });
    expect(updated.frequency).toBe("weekly");
    expect(updated.interval).toBe(1);
    expect(updated.nextDueDate >= todayIso()).toBe(true);

    await recordRecurringPayment(rule.id);
    await deleteRecurringPayment(rule.id);
    const db = getDb();
    expect(await db.recurringPayments.get(rule.id)).toBeUndefined();
    const linked = await db.transactions.filter((tx) => tx.recurringRuleId === rule.id).count();
    expect(linked).toBe(0);
  });
});

describe("goals repository", () => {
  it("completes a goal at its target, notifies once, and reopens when a contribution is removed", async () => {
    const goal = await createGoal({
      name: "New laptop",
      targetAmountMinor: 10_000_00,
      currency: "BDT",
      targetDate: "2027-06-01",
      monthlyContributionMinor: 2000_00,
      icon: "laptop",
      color: "#2B6CB0",
      notes: "",
    });
    const first = await addContribution(goal.id, { amountMinor: 6000_00, date: todayIso(), notes: "Bonus" });
    expect((await getDb().savingsGoals.get(goal.id))?.status).toBe("active");

    const second = await addContribution(goal.id, { amountMinor: 4000_00, date: todayIso(), notes: "Final push" });
    expect((await getDb().savingsGoals.get(goal.id))?.status).toBe("completed");
    const notifications = await getDb().notifications.where("dedupeKey").equals(`goal-complete:${goal.id}`).toArray();
    expect(notifications).toHaveLength(1);

    await deleteContribution(second.id);
    expect((await getDb().savingsGoals.get(goal.id))?.status).toBe("active");
    await deleteContribution(first.id);
    await updateGoal(goal.id, { currency: "USD" });
  });

  it("validates positive contributions", async () => {
    const goal = await createGoal({
      name: "Trip",
      targetAmountMinor: 50_000_00,
      currency: "BDT",
      icon: "plane",
      color: "#C27A1A",
      notes: "",
    });
    await expect(addContribution(goal.id, { amountMinor: 0, date: todayIso() })).rejects.toThrow(/greater than zero/);
  });
});

describe("categorization rules repository", () => {
  it("applies rules to uncategorized transactions only unless overwrite is explicit", async () => {
    const { bank } = await seedAccounts();
    const rule = await createRule({
      name: "Netflix",
      field: "merchant",
      matchingType: "contains",
      matchingValue: "netflix",
      categoryId: "cat-subscriptions",
      priority: 1,
      enabled: true,
    });
    const uncategorized = await createTransaction({
      description: "Monthly plan",
      merchant: "Netflix",
      amountMinor: 800_00,
      currency: "BDT",
      type: "expense",
      categoryId: null,
      accountId: bank.id,
      date: todayIso(),
    });
    const manual = await createTransaction({
      description: "Family plan",
      merchant: "Netflix",
      amountMinor: 800_00,
      currency: "BDT",
      type: "expense",
      categoryId: "cat-other-expense",
      accountId: bank.id,
      date: todayIso(),
    });

    expect(await applyRuleToExisting(rule.id)).toBe(1);
    expect((await getDb().transactions.get(uncategorized.id))?.categoryId).toBe("cat-subscriptions");
    expect((await getDb().transactions.get(manual.id))?.categoryId).toBe("cat-other-expense");

    expect(await applyRuleToExisting(rule.id, { overwrite: true })).toBe(2);
    expect((await getDb().transactions.get(manual.id))?.categoryId).toBe("cat-subscriptions");
  });
});

describe("budgets, CSV import, demo lifecycle, and backups", () => {
  it("rejects budgets that target income categories", async () => {
    const { bank } = await seedAccounts();
    void bank;
    await expect(
      createBudget({
        name: "Salary cap",
        amountMinor: 100_000,
        currency: "BDT",
        categoryId: "cat-salary",
        period: "monthly",
        startDate: toIsoDate(startOfMonth(new Date())),
        warningThreshold: 80,
      }),
    ).rejects.toThrow(/expense category/);
  });

  it("imports CSV rows atomically and skips duplicates by default", async () => {
    const { bank } = await seedAccounts();
    const categories = await getDb().categories.toArray();
    const today = todayIso();
    const rows = normalizeRows(
      [
        { Date: today, Details: "Lunch with team", Amount: "-1200" },
        { Date: today, Details: "Broken row", Amount: "oops" },
      ],
      { date: "Date", description: "Details", amount: "Amount" },
      { dateFormat: "yyyy-MM-dd", defaultCurrency: "BDT", existingCategories: categories },
    );
    const existing = await getDb().transactions.toArray();
    const flags = detectDuplicates(rows, existing, bank.id);
    const result = await runImport({ rows, flags, strategy: "skip", accountId: bank.id });
    expect(result.imported).toBe(1);
    expect(result.invalidRows).toHaveLength(1);
    expect(await getDb().transactions.count()).toBe(1);
    const notification = await getDb().notifications.filter((n) => n.type === "import-success").first();
    expect(notification?.description).toContain("1 transaction was imported");

    const rerun = normalizeRows(
      [{ Date: today, Details: "Lunch with team", Amount: "-1200" }],
      { date: "Date", description: "Details", amount: "Amount" },
      { dateFormat: "yyyy-MM-dd", defaultCurrency: "BDT", existingCategories: categories },
    );
    const rerunFlags = detectDuplicates(rerun, await getDb().transactions.toArray(), bank.id);
    const skipped = await runImport({ rows: rerun, flags: rerunFlags, strategy: "skip", accountId: bank.id });
    expect(skipped.imported).toBe(0);
    expect(skipped.skippedDuplicates).toBe(1);
    expect(await getDb().transactions.count()).toBe(1);
  });

  it("round-trips JSON backups and rejects malformed files", async () => {
    await loadDemoScenario("salaried");
    const before = await getDb().transactions.count();
    expect(before).toBeGreaterThan(100);
    const backup = await buildBackup();
    const text = JSON.stringify(backup);
    expect(() => parseBackupText("{not json")).toThrow(/not valid JSON/);
    expect(() => parseBackupText(JSON.stringify({ app: "other" }))).toThrow(/not valid/);

    const parsed = parseBackupText(text);
    await resetAllData();
    expect(await getDb().transactions.count()).toBe(0);
    await restoreBackup(parsed);
    expect(await getDb().transactions.count()).toBe(before);
    expect((await getDb().preferences.get("default"))?.onboardingCompleted).toBe(true);
    expect(await getDb().budgets.count()).toBe(backup.data.budgets.length);
    expect(await getDb().categories.count()).toBe(backup.data.categories.length);
  });

  it("clears only demo records and resets the whole workspace on demand", async () => {
    await loadDemoScenario("student");
    const { bank } = await seedAccounts();
    await createTransaction({
      description: "Manual note",
      merchant: "Local shop",
      amountMinor: 3_000,
      currency: "BDT",
      type: "expense",
      categoryId: "cat-groceries",
      accountId: bank.id,
      date: todayIso(),
    });
    const demoCount = await getDb().transactions.count();
    expect(demoCount).toBeGreaterThan(100);

    const cleared = await clearDemoData();
    expect(cleared.transactions).toBe(demoCount - 1);
    expect(cleared.accounts).toBe(3);
    const remaining = await getDb().transactions.toArray();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].description).toBe("Manual note");
    expect(await getDb().categories.count()).toBeGreaterThan(10);
    expect((await getDb().accounts.toArray()).map((account) => account.name).sort()).toEqual(["Cash", "Test Bank"]);

    await resetAllData();
    expect(await getDb().transactions.count()).toBe(0);
    expect(await getDb().preferences.count()).toBe(0);
  });
});
