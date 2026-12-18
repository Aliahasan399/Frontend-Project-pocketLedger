import { Suspense } from "react";
import type { Metadata } from "next";
import { TableSkeleton } from "@/components/shared/atoms";
import { RecurringView } from "@/features/recurring/recurring-view";

export const metadata: Metadata = {
  title: "Recurring payments",
};

export default function RecurringPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-8 w-56 animate-pulse rounded-lg bg-muted" />
          <TableSkeleton rows={6} />
        </div>
      }
    >
      <RecurringView />
    </Suspense>
  );
}
