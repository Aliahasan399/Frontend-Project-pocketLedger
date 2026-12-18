import { Suspense } from "react";
import type { Metadata } from "next";
import { TableSkeleton } from "@/components/shared/atoms";
import { SettingsView } from "@/features/settings/settings-view";

export const metadata: Metadata = {
  title: "Settings",
};

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-8 w-40 animate-pulse rounded-lg bg-muted" />
          <div className="h-10 w-full max-w-xl animate-pulse rounded-lg bg-muted" />
          <TableSkeleton rows={7} />
        </div>
      }
    >
      <SettingsView />
    </Suspense>
  );
}
