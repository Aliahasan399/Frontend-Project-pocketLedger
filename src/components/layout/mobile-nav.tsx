"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, MoreHorizontal, Upload, Zap } from "lucide-react";
import { MOBILE_PRIMARY_HREFS, NAV_ITEMS } from "@/constants/nav";
import { useUIStore } from "@/stores/ui-store";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

/**
 * Bottom navigation for phones and small tablets: four primary destinations
 * plus a More sheet with the remaining pages and quick actions.
 */
export function MobileNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const openTransactionDialog = useUIStore((state) => state.openTransactionDialog);
  const setQuickExpenseOpen = useUIStore((state) => state.setQuickExpenseOpen);

  const primary = MOBILE_PRIMARY_HREFS.map((href) => NAV_ITEMS.find((item) => item.href === href)).filter(
    (item): item is (typeof NAV_ITEMS)[number] => Boolean(item),
  );
  const secondary = NAV_ITEMS.filter((item) => !(MOBILE_PRIMARY_HREFS as readonly string[]).includes(item.href));

  const runAction = (action: () => void) => {
    setMoreOpen(false);
    action();
  };

  return (
    <>
      <nav
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-background/95 backdrop-blur-md lg:hidden"
        aria-label="Mobile primary navigation"
      >
        {primary.map((item) => {
          const Icon = item.icon;
          const active = item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[10.5px] font-medium transition-colors outline-none focus-visible:bg-muted",
                active ? "text-primary" : "text-muted-foreground",
              )}
            >
              <Icon className="size-[18px]" aria-hidden />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className="flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[10.5px] font-medium text-muted-foreground transition-colors outline-none focus-visible:bg-muted"
          aria-label="More navigation and quick actions"
        >
          <MoreHorizontal className="size-[18px]" aria-hidden />
          <span>More</span>
        </button>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="max-h-[85dvh] gap-0 rounded-t-2xl p-0">
          <SheetHeader className="px-5 pt-5 pb-3">
            <SheetTitle>More in PocketLedger</SheetTitle>
            <SheetDescription>Every page and quick action, a thumb tap away.</SheetDescription>
          </SheetHeader>

          <div className="scrollbar-thin space-y-5 overflow-y-auto px-5 pt-1 pb-8">
            <div className="grid grid-cols-2 gap-2">
              {secondary.map((item) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl border px-3 py-3 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active ? "border-primary bg-primary/5 text-foreground" : "border-border bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    <Icon className="size-4 text-primary" aria-hidden />
                    {item.label}
                  </Link>
                );
              })}
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-medium tracking-[0.14em] text-muted-foreground uppercase">Quick actions</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => runAction(() => setQuickExpenseOpen(true))}
                  className="flex items-center gap-2 rounded-xl bg-primary px-3 py-3 text-left text-sm font-medium text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Zap className="size-4" aria-hidden />
                  Quick expense
                </button>
                <button
                  type="button"
                  onClick={() => runAction(() => openTransactionDialog({ defaults: { type: "expense" } }))}
                  className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-3 text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowDownLeft className="size-4 text-primary" aria-hidden />
                  Add expense
                </button>
                <button
                  type="button"
                  onClick={() => runAction(() => openTransactionDialog({ defaults: { type: "income" } }))}
                  className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-3 text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowUpRight className="size-4 text-primary" aria-hidden />
                  Add income
                </button>
                <button
                  type="button"
                  onClick={() => runAction(() => openTransactionDialog({ defaults: { type: "transfer" } }))}
                  className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-3 text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowLeftRight className="size-4 text-primary" aria-hidden />
                  Transfer
                </button>
                <button
                  type="button"
                  onClick={() => runAction(() => router.push("/app/transactions?import=1"))}
                  className="col-span-2 flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-3 text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Upload className="size-4 text-primary" aria-hidden />
                  Import a bank CSV
                </button>
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
