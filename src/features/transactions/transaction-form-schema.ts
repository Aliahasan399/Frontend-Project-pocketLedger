import { z } from "zod";
import { parseAmountInput } from "@/lib/formatting/money";
import { TRANSACTION_TYPES } from "@/types/domain";
import type { Account } from "@/types/domain";

function positiveAmount(message = "Enter an amount greater than zero") {
  return z
    .string()
    .trim()
    .min(1, "Enter an amount")
    .superRefine((value, ctx) => {
      const parsed = parseAmountInput(value);
      if (parsed === null) {
        ctx.addIssue({ code: "custom", message: "Enter a valid amount, for example 1250 or 1,250.50" });
      } else if (parsed < 0) {
        ctx.addIssue({ code: "custom", message: "Amounts are positive. Pick Expense or Income for the direction." });
      } else if (parsed === 0) {
        ctx.addIssue({ code: "custom", message });
      }
    });
}

/** Schema is built per render because cross-currency transfers depend on the chosen accounts. */
export function createTransactionFormSchema(accounts: Account[]) {
  const activeAccounts = accounts;
  return z
    .object({
      type: z.enum(TRANSACTION_TYPES),
      amount: positiveAmount(),
      accountId: z.string().min(1, "Choose an account"),
      categoryId: z.string(),
      transferAccountId: z.string(),
      transferAmount: z.string(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date"),
      description: z.string().trim().min(1, "Add a short description").max(160, "Keep the description under 160 characters"),
      merchant: z.string().trim().max(120, "Keep the merchant under 120 characters"),
      notes: z.string().max(2000, "Notes are limited to 2000 characters"),
      tags: z.string().max(300, "Tags are limited to 300 characters"),
    })
    .superRefine((value, ctx) => {
      if (value.type !== "transfer") return;
      if (!value.transferAccountId) {
        ctx.addIssue({ code: "custom", path: ["transferAccountId"], message: "Choose where the money is going" });
        return;
      }
      if (value.transferAccountId === value.accountId) {
        ctx.addIssue({ code: "custom", path: ["transferAccountId"], message: "Pick a different destination account" });
        return;
      }
      const source = activeAccounts.find((account) => account.id === value.accountId);
      const destination = activeAccounts.find((account) => account.id === value.transferAccountId);
      if (source && destination && source.currency !== destination.currency) {
        const parsed = parseAmountInput(value.transferAmount);
        if (parsed === null || parsed <= 0) {
          ctx.addIssue({
            code: "custom",
            path: ["transferAmount"],
            message: `Enter how much ${destination.currency} arrives in the destination account`,
          });
        }
      }
    });
}

export type TransactionFormValues = z.infer<ReturnType<typeof createTransactionFormSchema>>;
