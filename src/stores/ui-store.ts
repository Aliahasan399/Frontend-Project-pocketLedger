"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

// Persisted UI state is optional; on the server (prerender) it falls back to a no-op store.
const noopStorage = {
  getItem: () => null,
  setItem: () => undefined,
  removeItem: () => undefined,
};
import type { PeriodPreset, DateRange } from "@/lib/dates/periods";
import type { CurrencyCode, TransactionType } from "@/types/domain";

export interface TransactionDialogDefaults {
  type?: TransactionType;
  accountId?: string;
  categoryId?: string | null;
  date?: string;
  amountMinor?: number;
  description?: string;
  merchant?: string;
  currency?: CurrencyCode;
}

interface TransactionDialogState {
  open: boolean;
  transactionId: string | null;
  defaults: TransactionDialogDefaults;
}

interface UIState {
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;

  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  notificationsOpen: boolean;
  setNotificationsOpen: (open: boolean) => void;
  mobileMoreOpen: boolean;
  setMobileMoreOpen: (open: boolean) => void;

  transactionDialog: TransactionDialogState;
  openTransactionDialog: (options?: { transactionId?: string; defaults?: TransactionDialogDefaults }) => void;
  closeTransactionDialog: () => void;

  quickExpenseOpen: boolean;
  setQuickExpenseOpen: (open: boolean) => void;

  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;

  /** Reporting period shared by the top bar and dashboard. */
  period: PeriodPreset;
  customRange: DateRange | null;
  setPeriod: (period: PeriodPreset, customRange?: DateRange | null) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

      commandOpen: false,
      setCommandOpen: (open) => set({ commandOpen: open }),
      notificationsOpen: false,
      setNotificationsOpen: (open) => set({ notificationsOpen: open }),
      mobileMoreOpen: false,
      setMobileMoreOpen: (open) => set({ mobileMoreOpen: open }),

      transactionDialog: { open: false, transactionId: null, defaults: {} },
      openTransactionDialog: (options) =>
        set({
          transactionDialog: {
            open: true,
            transactionId: options?.transactionId ?? null,
            defaults: options?.defaults ?? {},
          },
        }),
      closeTransactionDialog: () =>
        set({ transactionDialog: { open: false, transactionId: null, defaults: {} } }),

      quickExpenseOpen: false,
      setQuickExpenseOpen: (open) => set({ quickExpenseOpen: open }),

      shortcutsOpen: false,
      setShortcutsOpen: (open) => set({ shortcutsOpen: open }),

      period: "this-month",
      customRange: null,
      setPeriod: (period, customRange) =>
        set((state) => ({ period, customRange: customRange === undefined ? state.customRange : customRange })),
    }),
    {
      name: "pocketledger:ui",
      storage: createJSONStorage(() => (typeof window === "undefined" ? noopStorage : window.localStorage)),
      partialize: (state) => ({
        sidebarCollapsed: state.sidebarCollapsed,
        period: state.period,
        customRange: state.customRange,
      }),
    },
  ),
);
