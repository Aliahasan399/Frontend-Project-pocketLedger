"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  CircleHelp,
  LayoutDashboard,
  Menu,
  Plus,
  ReceiptText,
  Search,
  Settings,
  Target,
  Upload,
  Wallet,
  Zap,
} from "lucide-react";
import { NAV_ITEMS, NAV_LABELS_BY_HREF } from "@/constants/nav";
import { PERIOD_LABELS, PERIOD_PRESETS, resolvePeriod, type PeriodPreset } from "@/lib/dates/periods";
import { useUIStore } from "@/stores/ui-store";
import type { AppData } from "@/lib/db/app-data";
import { todayIso } from "@/lib/formatting/date";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Logo } from "@/components/shared/logo";
import { ThemeMenu } from "@/components/shared/theme-controls";
import { getInitials } from "@/components/layout/sidebar";

function titleForPath(pathname: string): string {
  if (NAV_LABELS_BY_HREF.has(pathname)) return NAV_LABELS_BY_HREF.get(pathname)!;
  const match = NAV_ITEMS.filter((item) => item.href !== "/app" && pathname.startsWith(item.href)).sort(
    (a, b) => b.href.length - a.href.length,
  )[0];
  return match?.label ?? "PocketLedger";
}

export function Topbar({ data }: { data: AppData }) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [draftRange, setDraftRange] = useState({ start: "", end: "" });

  const setCommandOpen = useUIStore((state) => state.setCommandOpen);
  const setNotificationsOpen = useUIStore((state) => state.setNotificationsOpen);
  const openTransactionDialog = useUIStore((state) => state.openTransactionDialog);
  const setQuickExpenseOpen = useUIStore((state) => state.setQuickExpenseOpen);
  const setShortcutsOpen = useUIStore((state) => state.setShortcutsOpen);

  const period = useUIStore((state) => state.period);
  const customRange = useUIStore((state) => state.customRange);
  const setPeriod = useUIStore((state) => state.setPeriod);

  const unread = data.notifications.filter((notification) => !notification.read).length;
  const displayName = data.preferences.displayName.trim() || "Local workspace";
  const initials = getInitials(data.preferences.displayName);
  const title = titleForPath(pathname);
  const showPeriod = pathname === "/app";

  const periodLabel = useMemo(() => {
    const resolved = resolvePeriod(period, customRange ?? undefined);
    return resolved.label;
  }, [period, customRange]);

  const applyCustomRange = () => {
    if (!draftRange.start || !draftRange.end) return;
    const ordered = draftRange.start <= draftRange.end ? draftRange : { start: draftRange.end, end: draftRange.start };
    setPeriod("custom", ordered);
    setCustomOpen(false);
  };

  const onPeriodChange = (value: string) => {
    if (value === "custom") {
      const resolved = resolvePeriod(period, customRange ?? undefined);
      setDraftRange({ start: resolved.start === "1970-01-01" ? todayIso() : resolved.start, end: resolved.end });
      setCustomOpen(true);
      return;
    }
    setPeriod(value as PeriodPreset, value === "custom" ? customRange : null);
  };

  const quickActions = [
    { label: "Quick expense", icon: Zap, run: () => setQuickExpenseOpen(true) },
    { label: "Add expense", icon: ArrowDownLeft, run: () => openTransactionDialog({ defaults: { type: "expense" } }) },
    { label: "Add income", icon: ArrowUpRight, run: () => openTransactionDialog({ defaults: { type: "income" } }) },
    { label: "Transfer money", icon: ArrowLeftRight, run: () => openTransactionDialog({ defaults: { type: "transfer" } }) },
    { label: "Import CSV", icon: Upload, run: () => router.push("/app/transactions?import=1") },
    { label: "Create budget", icon: LayoutDashboard, run: () => router.push("/app/budgets?new=1") },
    { label: "Create savings goal", icon: Target, run: () => router.push("/app/goals?new=1") },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border/80 bg-background/85 px-3 backdrop-blur-md sm:h-16 sm:px-5 lg:px-8">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="lg:hidden"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open navigation menu"
        >
          <Menu className="size-5" aria-hidden />
        </Button>

        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground sm:text-[15px]">{title}</span>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5">
          {showPeriod ? (
            <Select value={period} onValueChange={onPeriodChange}>
              <SelectTrigger
                size="sm"
                className="max-w-[132px] gap-1 border-border/70 bg-card text-xs sm:max-w-none"
                aria-label={`Reporting period: ${periodLabel}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {PERIOD_PRESETS.map((preset) => (
                  <SelectItem key={preset} value={preset}>
                    {PERIOD_LABELS[preset]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="hidden h-8 w-56 items-center gap-2 rounded-lg border border-border/70 bg-card px-2.5 text-left text-xs text-muted-foreground transition-colors outline-none hover:border-border hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:flex xl:w-64"
            aria-label="Search transactions and jump to pages"
          >
            <Search className="size-3.5 shrink-0" aria-hidden />
            <span className="flex-1 truncate">Search or jump to…</span>
            <kbd className="rounded border border-border bg-muted px-1 font-sans text-[10px] text-muted-foreground">Ctrl K</kbd>
          </button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setCommandOpen(true)}
            aria-label="Search"
          >
            <Search className="size-4" aria-hidden />
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" className="h-8 gap-1 px-2.5" aria-label="Quick actions">
                <Plus className="size-4" aria-hidden />
                <span className="hidden sm:inline">Add</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel>Quick actions</DropdownMenuLabel>
              {quickActions.map((action, index) => {
                const Icon = action.icon;
                return (
                  <div key={action.label}>
                    {index === 1 || index === 4 ? <DropdownMenuSeparator /> : null}
                    <DropdownMenuItem onSelect={action.run}>
                      <Icon className="size-4" aria-hidden />
                      {action.label}
                    </DropdownMenuItem>
                  </div>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="relative"
            onClick={() => setNotificationsOpen(true)}
            aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
          >
            <Bell className="size-4" aria-hidden />
            {unread > 0 ? (
              <span className="tabular absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold text-primary-foreground">
                {unread > 9 ? "9+" : unread}
              </span>
            ) : null}
          </Button>

          <div className="hidden sm:block">
            <ThemeMenu
              value={data.preferences.theme}
              onChange={async (theme) => {
                const { updatePreferences } = await import("@/lib/repositories/preferences");
                await updatePreferences({ theme });
              }}
            />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="hidden size-8 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary outline-none hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring md:flex"
                aria-label={`Account menu for ${displayName}`}
              >
                {initials}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="font-normal">
                <p className="text-sm font-medium text-foreground">{displayName}</p>
                <p className="text-xs text-muted-foreground">
                  Base currency · {data.preferences.baseCurrency}
                </p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/app/settings">
                  <Settings className="size-4" aria-hidden />
                  Settings
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setShortcutsOpen(true)}>
                <CircleHelp className="size-4" aria-hidden />
                Keyboard shortcuts
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/">
                  <Wallet className="size-4" aria-hidden />
                  Back to landing page
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* Mobile navigation drawer */}
      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="left" className="w-[292px] gap-0 p-0 sm:max-w-[300px]">
          <SheetHeader className="border-b border-border px-5 py-4">
            <SheetTitle asChild>
              <Link href="/app" onClick={() => setDrawerOpen(false)}>
                <Logo />
              </Link>
            </SheetTitle>
            <SheetDescription className="text-xs">
              {displayName} · data stored on this device
            </SheetDescription>
          </SheetHeader>
          <nav className="scrollbar-thin flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Mobile navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setDrawerOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden />
                  <span className="flex-1">{item.label}</span>
                  <span className="text-[11px] text-muted-foreground/70">{item.description.split(" ").slice(0, 2).join(" ")}</span>
                </Link>
              );
            })}
          </nav>
          <div className="space-y-2 border-t border-border px-5 py-4 text-xs text-muted-foreground">
            <div className="flex items-center justify-between">
              <span>{data.accounts.filter((account) => !account.archived).length} active accounts</span>
              <Link href="/app/settings" onClick={() => setDrawerOpen(false)} className="font-medium text-primary hover:underline">
                Settings
              </Link>
            </div>
            <p>PocketLedger keeps your ledger in this browser with IndexedDB. No bank connection is active.</p>
          </div>
        </SheetContent>
      </Sheet>

      {/* Custom reporting range */}
      <Dialog open={customOpen} onOpenChange={setCustomOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Custom reporting period</DialogTitle>
            <DialogDescription>Comparisons use the preceding range of the same length.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="custom-start">Start date</Label>
              <Input
                id="custom-start"
                type="date"
                value={draftRange.start}
                max={draftRange.end || undefined}
                onChange={(event) => setDraftRange((prev) => ({ ...prev, start: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="custom-end">End date</Label>
              <Input
                id="custom-end"
                type="date"
                value={draftRange.end}
                min={draftRange.start || undefined}
                onChange={(event) => setDraftRange((prev) => ({ ...prev, end: event.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCustomOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={applyCustomRange} disabled={!draftRange.start || !draftRange.end}>
              Apply range
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
