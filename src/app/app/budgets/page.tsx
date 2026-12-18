import { Suspense } from "react";
import type { Metadata } from "next";
import { TableSkeleton } from "@/components/shared/atoms";
import { BudgetsView } from "@/features/budgets/budgets-view";

export const metadata: Metadata = {
  title: "Budgets",
};

export default function BudgetsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
          <TableSkeleton rows={6} />
        </div>
      }
    >
      <BudgetsView />
    </Suspense>
  );
}
