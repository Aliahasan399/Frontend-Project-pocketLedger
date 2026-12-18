"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAppData, AppDataProvider } from "@/hooks/use-app-data";
import { useIsClient } from "@/hooks/use-is-client";
import { FormattersProvider } from "@/hooks/use-format";
import { useUIStore } from "@/stores/ui-store";
import { applyReducedMotion, applyTheme, watchSystemTheme } from "@/lib/theme";
import { buildGeneratedNotifications } from "@/lib/notifications/engine";
import { addNotifications } from "@/lib/repositories/notifications";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { MobileNav } from "@/components/layout/mobile-nav";
import { CommandPalette } from "@/components/shared/command-palette";
import { NotificationsSheet } from "@/components/shared/notifications-sheet";
import { ShortcutsDialog } from "@/components/shared/shortcuts-dialog";
import { TransactionDialog } from "@/features/transactions/transaction-dialog";
import { QuickExpenseDialog } from "@/features/transactions/quick-expense-dialog";
import { LogoMark } from "@/components/shared/logo";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
}

function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh w-full bg-background" aria-busy="true" aria-label="Loading PocketLedger">
      <div className="hidden w-[244px] shrink-0 border-r border-border bg-sidebar p-4 lg:block">
        <div className="mb-8 flex items-center gap-2.5">
          <LogoMark />
          <div className="h-4 w-28 animate-pulse rounded bg-muted" />
        </div>
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="h-8 animate-pulse rounded-lg bg-muted/70" />
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-16 items-center justify-between border-b border-border px-6">
          <div className="h-4 w-32 animate-pulse rounded bg-muted" />
          <div className="h-8 w-40 animate-pulse rounded-lg bg-muted" />
        </div>
        <div className="mx-auto w-full max-w-[1400px] space-y-5 px-4 py-6 sm:px-6 lg:px-8">
          <div className="h-8 w-64 animate-pulse rounded-lg bg-muted" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-28 animate-pulse rounded-xl bg-muted/70" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="h-72 animate-pulse rounded-xl bg-muted/70 lg:col-span-2" />
            <div className="h-72 animate-pulse rounded-xl bg-muted/70" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Client shell for every /app route. Gates rendering until local data has
 * loaded (so IndexedDB is never touched during SSR), redirects first-time
 * visitors to onboarding, syncs theme/motion preferences, wires global
 * shortcuts, and hosts app-wide dialogs.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const mounted = useIsClient();
  const data = useAppData();
  const syncRanRef = useRef(false);

  const setCommandOpen = useUIStore((state) => state.setCommandOpen);
  const openTransactionDialog = useUIStore((state) => state.openTransactionDialog);
  const setQuickExpenseOpen = useUIStore((state) => state.setQuickExpenseOpen);
  const setShortcutsOpen = useUIStore((state) => state.setShortcutsOpen);

  const onboarded = data?.preferences.onboardingCompleted ?? false;

  useEffect(() => {
    if (mounted && data && !onboarded) {
      router.replace("/onboarding");
    }
  }, [mounted, data, onboarded, router]);

  const theme = data?.preferences.theme;
  const reducedMotion = data?.preferences.reducedMotion;

  useEffect(() => {
    if (mounted && theme) applyTheme(theme);
  }, [mounted, theme]);

  useEffect(() => {
    if (!mounted || theme !== "system") return;
    return watchSystemTheme(() => applyTheme("system"));
  }, [mounted, theme]);

  useEffect(() => {
    if (mounted && reducedMotion) applyReducedMotion(reducedMotion);
  }, [mounted, reducedMotion]);

  // Generate in-app alerts from real budget, bill, and goal state once per session.
  useEffect(() => {
    if (!mounted || !data || !onboarded || syncRanRef.current) return;
    syncRanRef.current = true;
    const drafts = buildGeneratedNotifications(data);
    if (drafts.length > 0) {
      void addNotifications(drafts).catch(() => undefined);
    }
  }, [mounted, data, onboarded]);

  useEffect(() => {
    if (!mounted) return;
    const handler = (event: KeyboardEvent) => {
      const modifier = event.metaKey || event.ctrlKey;
      if (modifier && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(true);
        return;
      }
      if (modifier || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      // Let open dialogs and menus handle their own keys.
      const dialogOpen = document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"]');
      if (dialogOpen) return;

      if (event.key === "/") {
        event.preventDefault();
        setCommandOpen(true);
      } else if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        openTransactionDialog();
      } else if (event.key.toLowerCase() === "q") {
        event.preventDefault();
        setQuickExpenseOpen(true);
      } else if (event.key === "?") {
        event.preventDefault();
        setShortcutsOpen(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [mounted, setCommandOpen, openTransactionDialog, setQuickExpenseOpen, setShortcutsOpen]);

  // Reset scroll on route change for a predictable page entry.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);

  if (!mounted || !data) return <ShellSkeleton />;

  if (!onboarded) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background px-6 text-center">
        <LogoMark className="size-10" />
        <p className="text-sm font-medium">Setting up your workspace…</p>
        <p className="max-w-xs text-xs text-muted-foreground">Taking you to the short setup flow. Your data stays on this device.</p>
      </div>
    );
  }

  return (
    <FormattersProvider preferences={data.preferences}>
      <AppDataProvider value={data}>
      <TooltipProvider delayDuration={250}>
        <a
          href="#main-content"
          className="sr-only z-[100] rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to main content
        </a>
        <div className="flex min-h-dvh w-full bg-background text-foreground">
          <Sidebar data={data} />
          <div className="flex min-w-0 flex-1 flex-col">
            <Topbar data={data} />
            <main id="main-content" className="mx-auto w-full max-w-[1400px] flex-1 px-4 pt-5 pb-24 sm:px-6 sm:pt-6 lg:px-8 lg:pb-10">
              {children}
            </main>
          </div>
          <MobileNav />
        </div>
        <CommandPalette />
        <NotificationsSheet />
        <ShortcutsDialog />
        <TransactionDialog />
        <QuickExpenseDialog />
      </TooltipProvider>
      </AppDataProvider>
    </FormattersProvider>
  );
}
