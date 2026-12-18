"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shared/atoms";

export const CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
] as const;

export function chartColor(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length];
}

/** Shared axis styling for Recharts. */
export const AXIS_PROPS = {
  tickLine: false,
  axisLine: false,
  tick: { fill: "var(--muted-foreground)", fontSize: 11 },
  tickMargin: 8,
} as const;

export interface ChartSummaryRow {
  label: string;
  value: string;
}

/**
 * Accessible wrapper around every chart: a caption, an empty state driven by
 * real data availability, a role="img" frame with a text label, and a
 * screen-reader-only data table with the values the chart plots.
 */
export function ChartFrame({
  title,
  description,
  children,
  summary = [],
  summaryLabel = "Value",
  empty,
  emptyTitle = "Nothing to chart yet",
  emptyDescription = "Add a few transactions in this period and the chart will fill in automatically.",
  emptyIcon,
  action,
  footer,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  summary?: ChartSummaryRow[];
  summaryLabel?: string;
  empty: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyIcon?: LucideIcon;
  action?: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  const ariaLabel = empty
    ? `${title}: no data`
    : `${title}. ${description ?? ""} ${summary
        .slice(0, 12)
        .map((row) => `${row.label}: ${row.value}`)
        .join("; ")}`;

  return (
    <figure className={cn("flex min-w-0 flex-col gap-4", className)}>
      <figcaption className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium text-foreground">{title}</p>
          {description ? <p className="text-xs leading-relaxed text-muted-foreground">{description}</p> : null}
        </div>
        {action ? <div className="flex items-center gap-1.5">{action}</div> : null}
      </figcaption>

      {empty ? (
        <EmptyState
          icon={emptyIcon}
          title={emptyTitle}
          description={emptyDescription}
          className="min-h-[200px]"
        />
      ) : (
        <>
          <div role="img" aria-label={ariaLabel} className="w-full min-w-0">
            {children}
          </div>
          {summary.length > 0 ? (
            // The wrapper clips the table; `sr-only` on a table element itself does not reliably
            // constrain its layout width in browsers.
            <div className="sr-only">
              <table>
                <caption>{title} data</caption>
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col">{summaryLabel}</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.map((row) => (
                    <tr key={row.label}>
                      <th scope="row">{row.label}</th>
                      <td>{row.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}
      {footer ? <div>{footer}</div> : null}
    </figure>
  );
}

export interface TooltipEntry {
  name?: string | number;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
  payload?: Record<string, unknown>;
}

/** Lightweight tooltip card shared by the dashboard and report charts. */
export function ChartTooltip({
  active,
  payload,
  label,
  formatValue,
  formatLabel,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
  formatValue?: (value: number, name: string) => string;
  formatLabel?: (label: string | number) => string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const visible = payload.filter((entry) => typeof entry.value === "number");
  if (visible.length === 0) return null;
  return (
    <div className="min-w-[150px] rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
      {label !== undefined ? (
        <p className="mb-1.5 font-medium text-foreground">{formatLabel ? formatLabel(label) : String(label)}</p>
      ) : null}
      <div className="space-y-1">
        {visible.map((entry, index) => {
          const name = String(entry.name ?? entry.dataKey ?? "");
          const value = typeof entry.value === "number" ? entry.value : Number(entry.value);
          return (
            <div key={`${name}-${index}`} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className="size-2 rounded-full" style={{ backgroundColor: entry.color ?? chartColor(index) }} aria-hidden />
                {name}
              </span>
              <span className="tabular font-medium text-foreground">
                {formatValue ? formatValue(value, name) : value.toLocaleString()}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
