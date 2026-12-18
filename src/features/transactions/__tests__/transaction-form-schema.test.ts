import { describe, expect, it } from "vitest";
import { createTransactionFormSchema } from "@/features/transactions/transaction-form-schema";
import { makeAccount } from "@/test/fixtures";

const accounts = [
  makeAccount({ id: "acc-bdt", currency: "BDT", name: "Bank" }),
  makeAccount({ id: "acc-usd", currency: "USD", name: "Travel card" }),
];
const schema = createTransactionFormSchema(accounts);

const validExpense = {
  type: "expense" as const,
  amount: "1,250.50",
  accountId: "acc-bdt",
  categoryId: "cat-food",
  transferAccountId: "",
  transferAmount: "",
  date: "2026-03-10",
  description: "Team lunch",
  merchant: "Cafe",
  notes: "",
  tags: "",
};

describe("transaction form schema", () => {
  it("accepts a well-formed expense, including formatted amounts", () => {
    expect(schema.safeParse(validExpense).success).toBe(true);
  });

  it.each([
    ["", "Enter an amount"],
    ["abc", "Enter a valid amount"],
    ["0", "greater than zero"],
    ["-50", "Amounts are positive"],
  ])("rejects an invalid amount %j", (amount, message) => {
    const result = schema.safeParse({ ...validExpense, amount });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message).join(" ")).toMatch(new RegExp(message, "i"));
    }
  });

  it("requires a description, an account, and a valid ISO date", () => {
    const missingDescription = schema.safeParse({ ...validExpense, description: "   " });
    expect(missingDescription.success).toBe(false);
    const missingAccount = schema.safeParse({ ...validExpense, accountId: "" });
    expect(missingAccount.success).toBe(false);
    const badDate = schema.safeParse({ ...validExpense, date: "31/01/2026" });
    expect(badDate.success).toBe(false);
  });

  it("validates transfers: destination required, different from source, no category needed", () => {
    const base = { ...validExpense, type: "transfer" as const, categoryId: "", transferAccountId: "" };
    const withoutDestination = schema.safeParse(base);
    expect(withoutDestination.success).toBe(false);
    if (!withoutDestination.success) {
      expect(withoutDestination.error.issues[0].path).toEqual(["transferAccountId"]);
      expect(withoutDestination.error.issues[0].message).toMatch(/where the money is going/i);
    }

    const sameAccount = schema.safeParse({ ...base, transferAccountId: "acc-bdt" });
    expect(sameAccount.success).toBe(false);

    const sameCurrencyTransfer = schema.safeParse({ ...base, transferAccountId: "acc-usd" });
    expect(sameCurrencyTransfer.success).toBe(false);
    if (!sameCurrencyTransfer.success) {
      expect(sameCurrencyTransfer.error.issues[0].path).toEqual(["transferAmount"]);
    }
  });

  it("asks for the received amount on cross-currency transfers", () => {
    const crossCurrency = {
      ...validExpense,
      type: "transfer" as const,
      amount: "12250",
      categoryId: "",
      accountId: "acc-bdt",
      transferAccountId: "acc-usd",
    };
    expect(schema.safeParse(crossCurrency).success).toBe(false);
    expect(schema.safeParse({ ...crossCurrency, transferAmount: "100" }).success).toBe(true);
    expect(schema.safeParse({ ...crossCurrency, transferAmount: "0" }).success).toBe(false);
  });
});
