"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  CalendarClock,
  CircleAlert,
  CircleCheck,
  CircleX,
  Info,
  PartyPopper,
  RefreshCw,
  Repeat,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/hooks/use-app-data";
import { useUIStore } from "@/stores/ui-store";
import { relativeTimeFromNow } from "@/lib/formatting/date";
import { buildGeneratedNotifications } from "@/lib/notifications/engine";
import {
  clearNotifications,
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/repositories/notifications";
import { addNotifications } from "@/lib/repositories/notifications";
import { errorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, EmptyState } from "@/components/shared/atoms";
import type { AppNotification, NotificationType } from "@/types/domain";

const TYPE_ICONS: Record<NotificationType, { icon: typeof Bell; className: string }> = {
  "budget-warning": { icon: TriangleAlert, className: "bg-warning/15 text-warning" },
  "budget-exceeded": { icon: CircleAlert, className: "bg-destructive/10 text-destructive" },
  subscription: { icon: Repeat, className: "bg-info/10 text-info" },
  "bill-due": { icon: CalendarClock, className: "bg-info/10 text-info" },
  "savings-milestone": { icon: PartyPopper, className: "bg-success/10 text-success" },
  "import-success": { icon: CircleCheck, className: "bg-success/10 text-success" },
  "import-failed": { icon: CircleX, className: "bg-destructive/10 text-destructive" },
  "data-warning": { icon: TriangleAlert, className: "bg-warning/15 text-warning" },
  info: { icon: Info, className: "bg-muted text-muted-foreground" },
};

export function NotificationsSheet() {
  const router = useRouter();
  const data = useAppData();
  const open = useUIStore((state) => state.notificationsOpen);
  const setOpen = useUIStore((state) => state.setNotificationsOpen);
  const [confirmClear, setConfirmClear] = useState(false);
  const [scanning, setScanning] = useState(false);

  const notifications = data?.notifications ?? [];
  const unread = notifications.filter((item) => !item.read).length;

  const handleOpenChange = (next: boolean) => setOpen(next);

  const onSelect = async (notification: AppNotification) => {
    try {
      if (!notification.read) await markNotificationRead(notification.id, true);
      if (notification.relatedHref) {
        setOpen(false);
        router.push(notification.relatedHref);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const scan = async () => {
    if (!data) return;
    setScanning(true);
    try {
      const drafts = buildGeneratedNotifications(data);
      const created = await addNotifications(drafts);
      toast.success(created > 0 ? `${created} new ${created === 1 ? "alert" : "alerts"} found` : "You're all caught up", {
        description: created > 0 ? "Generated from your current budgets, bills, and goals." : "No new budget, bill, or goal alerts right now.",
      });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setScanning(false);
    }
  };

  return (
    <>
      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b border-border px-5 py-4">
            <div className="flex items-start justify-between gap-3 pr-8">
              <div>
                <SheetTitle className="flex items-center gap-2 text-base">
                  Notifications
                  {unread > 0 ? (
                    <span className="tabular rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                      {unread} unread
                    </span>
                  ) : null}
                </SheetTitle>
                <SheetDescription className="mt-1 text-xs">
                  Alerts are generated on this device from your budgets, recurring payments, and savings goals.
                </SheetDescription>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={scan} disabled={scanning}>
                <RefreshCw className={cn("size-3.5", scanning && "animate-spin")} aria-hidden />
                Scan for alerts
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={unread === 0}
                onClick={async () => {
                  await markAllNotificationsRead();
                  toast.success("All notifications marked as read");
                }}
              >
                Mark all read
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                disabled={notifications.length === 0}
                onClick={() => setConfirmClear(true)}
              >
                Clear all
              </Button>
            </div>
          </SheetHeader>

          <div className="scrollbar-thin flex-1 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={Bell}
                  title="No notifications yet"
                  description="When a budget nears its limit, a bill is due soon, or a savings goal hits its target, the alert appears here."
                  action={
                    <Button type="button" size="sm" variant="outline" onClick={scan} disabled={scanning}>
                      Scan current data
                    </Button>
                  }
                />
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {notifications.map((notification) => {
                  const meta = TYPE_ICONS[notification.type] ?? TYPE_ICONS.info;
                  const Icon = meta.icon;
                  return (
                    <li key={notification.id} className={cn("group relative flex gap-3 px-5 py-3.5", !notification.read && "bg-primary/[0.035]")}>
                      <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg", meta.className)}>
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => void onSelect(notification)}
                          className="block w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                        >
                          <p className={cn("text-sm leading-snug", notification.read ? "font-normal text-foreground/85" : "font-medium text-foreground")}>
                            {!notification.read ? <span className="mr-1.5 inline-block size-1.5 rounded-full bg-primary align-middle" aria-hidden /> : null}
                            {!notification.read ? <span className="sr-only">Unread: </span> : null}
                            {notification.title}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{notification.description}</p>
                          <p className="mt-1.5 text-[11px] text-muted-foreground/80">
                            {relativeTimeFromNow(notification.createdAt)}
                            {notification.relatedHref ? " · Open to review" : ""}
                          </p>
                        </button>
                        <div className="mt-2 flex gap-1.5">
                          {!notification.read ? (
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={async () => {
                                await markNotificationRead(notification.id, true);
                              }}
                            >
                              Mark read
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            className="text-muted-foreground"
                            onClick={async () => {
                              await deleteNotification(notification.id);
                            }}
                            aria-label={`Delete notification: ${notification.title}`}
                          >
                            <Trash2 className="size-3" aria-hidden />
                            Remove
                          </Button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="border-t border-border px-5 py-3 text-[11px] leading-relaxed text-muted-foreground">
            These are in-app notifications only. PocketLedger never sends email, SMS, or push messages, and it never asks for
            browser notification permission on its own.
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Clear all notifications?"
        description="This removes every in-app notification, including import receipts and demo notes. Your accounts and transactions are not affected."
        confirmLabel="Clear notifications"
        destructive
        onConfirm={async () => {
          await clearNotifications();
          setConfirmClear(false);
          toast.success("Notifications cleared");
        }}
      />
    </>
  );
}
