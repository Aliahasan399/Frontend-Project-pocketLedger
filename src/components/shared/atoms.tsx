"use client";

import { createElement, type ComponentType, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFormatters } from "@/hooks/use-format";
import { resolveIcon } from "@/lib/icons";
import type { CurrencyCode } from "@/types/domain";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export function Money({
  amountMinor,
  currency,
  signDisplay,
  className,
}: {
  amountMinor: number;
  currency?: CurrencyCode;
  signDisplay?: "auto" | "always" | "never" | "exceptZero";
  className?: string;
}) {
  const formatters = useFormatters();
  return (
    <span className={cn("tabular whitespace-nowrap", className)}>
      {formatters.formatMoney(amountMinor, currency, signDisplay ? { signDisplay } : undefined)}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  children,
  eyebrow,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0 space-y-1">
        {eyebrow ? (
          <p className="text-[11px] font-medium tracking-[0.16em] text-muted-foreground uppercase">{eyebrow}</p>
        ) : null}
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">{title}</h1>
        {description ? <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2 md:justify-end">{children}</div> : null}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  const Icon = icon;
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-muted/30 px-6 py-10 text-center",
        className,
      )}
    >
      {Icon ? (
        <span className="flex size-10 items-center justify-center rounded-full bg-background text-muted-foreground ring-1 ring-border">
          <Icon className="size-5" aria-hidden />
        </span>
      ) : null}
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="mx-auto max-w-md text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

export type StatusTone = "neutral" | "success" | "warning" | "danger" | "info";

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: "bg-muted text-muted-foreground ring-border",
  success: "bg-success/10 text-success ring-success/20",
  warning: "bg-warning/15 text-[color-mix(in_oklch,var(--warning),black_28%)] ring-warning/30 dark:text-warning",
  danger: "bg-destructive/10 text-destructive ring-destructive/20",
  info: "bg-info/10 text-info ring-info/20",
};

export function StatusPill({
  tone = "neutral",
  children,
  icon: Icon,
  className,
}: {
  tone?: StatusTone;
  children: ReactNode;
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap",
        TONE_CLASSES[tone],
        className,
      )}
    >
      {Icon ? <Icon className="size-3.5" aria-hidden /> : null}
      {children}
    </span>
  );
}

/** Text + icon accompaniment so status is never conveyed by colour alone. */
export function CategoryLabel({
  name,
  color,
  icon,
  className,
}: {
  name: string;
  color: string;
  icon: string;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <span
        className="flex size-6 shrink-0 items-center justify-center rounded-md"
        style={{ backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)`, color }}
        aria-hidden
      >
        <IconGlyph icon={icon} className="size-3.5" />
      </span>
      <span className="truncate">{name}</span>
    </span>
  );
}

/** Renders a stored icon key through createElement so the component identity stays stable. */
export function IconGlyph({ icon, className }: { icon: string | null | undefined; className?: string }) {
  return createElement(resolveIcon(icon), { className, "aria-hidden": true });
}

export function ProgressBar({
  value,
  tone = "default",
  className,
  label,
}: {
  /** Percent from 0 to 100 (values outside are clamped visually). */
  value: number;
  tone?: "default" | "success" | "warning" | "danger";
  className?: string;
  label?: string;
}) {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
  const toneClass = {
    default: "bg-primary",
    success: "bg-success",
    warning: "bg-warning",
    danger: "bg-destructive",
  }[tone];
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-label={label}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-500 ease-out", toneClass)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function ColorSwatchPicker({
  value,
  onChange,
  colors,
  label = "Colour",
}: {
  value: string;
  onChange: (color: string) => void;
  colors: readonly string[];
  label?: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {colors.map((color) => (
        <button
          key={color}
          type="button"
          onClick={() => onChange(color)}
          aria-label={`${label} ${color}`}
          aria-pressed={value === color}
          className={cn(
            "size-7 rounded-full ring-offset-2 ring-offset-background transition-transform outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === color ? "ring-2 ring-foreground" : "hover:scale-110",
          )}
          style={{ backgroundColor: color }}
        >
          <span className="sr-only">{color}</span>
        </button>
      ))}
    </div>
  );
}

export function IconPicker({
  value,
  onChange,
  icons,
  label = "Icon",
}: {
  value: string;
  onChange: (icon: string) => void;
  icons: readonly string[];
  label?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="scrollbar-thin grid max-h-36 grid-cols-7 gap-1 overflow-y-auto rounded-lg border border-border p-1.5 sm:grid-cols-9"
    >
      {icons.map((key) => {
        const Icon = resolveIcon(key);
        return (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            aria-label={`${label}: ${key.replace(/-/g, " ")}`}
            aria-pressed={value === key}
            className={cn(
              "flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
              value === key && "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden />
          </button>
        );
      })}
    </div>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  onConfirm,
  destructive = false,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
  destructive?: boolean;
  children?: ReactNode;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              void onConfirm();
            }}
            className={cn(destructive && "bg-destructive text-white hover:bg-destructive/90")}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-xs font-medium text-destructive">
      {message}
    </p>
  );
}

/** Small icon + text pair used in metadata rows and lists. */
export function MetaItem({
  icon,
  children,
  className,
}: {
  icon: LucideIcon | ComponentType<{ className?: string }>;
  children: ReactNode;
  className?: string;
}) {
  const Icon = icon as LucideIcon;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {children}
    </span>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-hidden>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="h-11 animate-pulse rounded-lg bg-muted" />
      ))}
    </div>
  );
}

export function InlineButton({
  children,
  onClick,
  className,
  ariaLabel,
}: {
  children: ReactNode;
  onClick: () => void;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <Button variant="link" size="sm" onClick={onClick} aria-label={ariaLabel} className={cn("h-auto px-0 py-0 text-xs", className)}>
      {children}
    </Button>
  );
}
