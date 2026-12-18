"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { NAV_ITEMS, type NavItem } from "@/constants/nav";
import { useUIStore } from "@/stores/ui-store";
import type { AppData } from "@/lib/db/app-data";
import { cn } from "@/lib/utils";
import { Logo, LogoMark } from "@/components/shared/logo";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";

const GROUPS: { label: string; hrefs: string[] }[] = [
  { label: "Workspace", hrefs: ["/app", "/app/transactions", "/app/budgets", "/app/accounts"] },
  { label: "Planning", hrefs: ["/app/recurring", "/app/goals", "/app/calendar"] },
  { label: "Understand", hrefs: ["/app/reports", "/app/insights"] },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/app") return pathname === "/app";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Sidebar({ data }: { data: AppData }) {
  const pathname = usePathname();
  const collapsed = useUIStore((state) => state.sidebarCollapsed);
  const toggleSidebar = useUIStore((state) => state.toggleSidebar);

  const itemsByHref = new Map(NAV_ITEMS.map((item) => [item.href, item]));
  const unread = data.notifications.filter((notification) => !notification.read).length;
  const displayName = data.preferences.displayName.trim() || "Local workspace";
  const initials = getInitials(data.preferences.displayName);

  const renderItem = (item: NavItem) => {
    const active = isActive(pathname, item.href);
    const Icon = item.icon;
    const showBadge = item.href === "/app/insights" && unread > 0;
    const link = (
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
          collapsed && "justify-center px-0",
          active
            ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
            : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
        )}
      >
        <Icon className={cn("size-4 shrink-0", active ? "text-primary" : "text-muted-foreground group-hover:text-sidebar-foreground")} aria-hidden />
        {!collapsed ? <span className="flex-1 truncate">{item.label}</span> : null}
        {!collapsed && showBadge ? (
          <span className="tabular rounded-full bg-primary/10 px-1.5 text-[11px] font-medium text-primary">{unread}</span>
        ) : null}
        {collapsed ? <span className="sr-only">{item.label}</span> : null}
      </Link>
    );

    if (!collapsed) return <div key={item.href}>{link}</div>;
    return (
      <Tooltip key={item.href}>
        <TooltipTrigger asChild>{link}</TooltipTrigger>
        <TooltipContent side="right" className="flex items-center gap-2">
          {item.label}
          {showBadge ? <span className="tabular rounded-full bg-primary/15 px-1.5 text-[11px] text-primary">{unread}</span> : null}
        </TooltipContent>
      </Tooltip>
    );
  };

  const settings = itemsByHref.get("/app/settings");

  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 lg:flex",
        collapsed ? "w-[72px]" : "w-[244px]",
      )}
      aria-label="Primary"
    >
      <div className={cn("flex h-16 items-center border-b border-sidebar-border/70 px-4", collapsed && "justify-center px-0")}>
        <Link href="/app" className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring" aria-label="PocketLedger dashboard">
          {collapsed ? <LogoMark /> : <Logo />}
        </Link>
      </div>

      <nav className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {GROUPS.map((group) => (
          <div key={group.label} className="space-y-1">
            {!collapsed ? (
              <p className="px-2.5 pb-1 text-[10.5px] font-medium tracking-[0.14em] text-muted-foreground/80 uppercase">{group.label}</p>
            ) : (
              <div className="mx-auto mb-2 h-px w-6 bg-sidebar-border" aria-hidden />
            )}
            {group.hrefs.map((href) => {
              const item = itemsByHref.get(href);
              return item ? renderItem(item) : null;
            })}
          </div>
        ))}
      </nav>

      <div className="space-y-1 border-t border-sidebar-border/70 px-3 py-3">
        <div className="mb-1 hidden items-center gap-2 rounded-lg bg-sidebar-accent/50 px-2.5 py-2 lg:flex">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
            {initials}
          </span>
          {!collapsed ? (
            <div className="min-w-0 leading-tight">
              <p className="truncate text-xs font-medium text-sidebar-foreground">{displayName}</p>
              <p className="text-[11px] text-muted-foreground">Stored on this device</p>
            </div>
          ) : null}
        </div>
        {settings ? renderItem(settings) : null}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={toggleSidebar}
          className={cn(
            "w-full justify-start gap-2.5 px-2.5 text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
            collapsed && "justify-center px-0",
          )}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
        >
          {collapsed ? <PanelLeftOpen className="size-4" aria-hidden /> : <PanelLeftClose className="size-4" aria-hidden />}
          {!collapsed ? <span className="text-sm">Collapse sidebar</span> : null}
        </Button>
      </div>
    </aside>
  );
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "PL";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
