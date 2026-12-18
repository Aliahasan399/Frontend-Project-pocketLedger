import { Suspense } from "react";
import type { Metadata } from "next";
import { TableSkeleton } from "@/components/shared/atoms";
import { GoalsView } from "@/features/goals/goals-view";

export const metadata: Metadata = {
  title: "Savings goals",
};

export default function GoalsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
          <TableSkeleton rows={6} />
        </div>
      }
    >
      <GoalsView />
    </Suspense>
  );
}
