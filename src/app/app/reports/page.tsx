import type { Metadata } from "next";
import { ReportsView } from "@/features/reports/reports-view";

export const metadata: Metadata = {
  title: "Reports & analytics",
};

export default function ReportsPage() {
  return <ReportsView />;
}
