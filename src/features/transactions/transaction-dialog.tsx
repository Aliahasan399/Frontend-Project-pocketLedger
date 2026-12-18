"use client";

import { useAppData } from "@/hooks/use-app-data";
import { useUIStore } from "@/stores/ui-store";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TransactionForm } from "@/features/transactions/transaction-form";

/** Single app-wide host for creating and editing transactions from anywhere. */
export function TransactionDialog() {
  const data = useAppData();
  const transactionDialog = useUIStore((state) => state.transactionDialog);
  const closeTransactionDialog = useUIStore((state) => state.closeTransactionDialog);

  const isEdit = Boolean(transactionDialog.transactionId);
  const transaction = isEdit && data ? data.transactions.find((item) => item.id === transactionDialog.transactionId) : undefined;
  const missing = isEdit && data && !transaction;

  return (
    <Dialog
      open={transactionDialog.open}
      onOpenChange={(open) => {
        if (!open) closeTransactionDialog();
      }}
    >
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto p-5 sm:max-w-xl sm:p-6">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-lg">{isEdit ? "Edit transaction" : "Add transaction"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Changes update account balances, budgets, and reports immediately."
              : "Record an expense, income, refund, or a transfer between your own accounts."}
          </DialogDescription>
        </DialogHeader>

        {missing ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            That transaction no longer exists. It may have been deleted in another tab.
          </p>
        ) : data ? (
          <TransactionForm
            key={transactionDialog.transactionId ?? "new"}
            mode={isEdit ? "edit" : "create"}
            transaction={transaction}
            defaults={transactionDialog.defaults}
            onDone={() => closeTransactionDialog()}
            onCancel={() => closeTransactionDialog()}
          />
        ) : (
          <div className="h-56 animate-pulse rounded-lg bg-muted" aria-hidden />
        )}
      </DialogContent>
    </Dialog>
  );
}
