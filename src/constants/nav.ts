import {
  ArrowLeftRight,
  CalendarDays,
  ChartLine,
  ChartPie,
  LayoutDashboard,
  Lightbulb,
  type LucideIcon,
  ReceiptText,
  Repeat,
  Settings,
  Target,
  Wallet,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Short description used by the command palette and mobile drawer. */
  description: string;
  /** Whether this item appears in the mobile bottom bar. */
  mobilePrimary?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/app", label: "Dashboard", icon: LayoutDashboard, description: "Your money at a glance", mobilePrimary: true },
  { href: "/app/transactions", label: "Transactions", icon: ReceiptText, description: "Search, add, and categorize activity", mobilePrimary: true },
  { href: "/app/budgets", label: "Budgets", icon: ChartPie, description: "Spending limits and progress", mobilePrimary: true },
  { href: "/app/accounts", label: "Accounts", icon: Wallet, description: "Balances and transfers" },
  { href: "/app/recurring", label: "Recurring", icon: Repeat, description: "Bills, subscriptions, and income" },
  { href: "/app/goals", label: "Goals", icon: Target, description: "Savings targets and contributions", mobilePrimary: true },
  { href: "/app/reports", label: "Reports", icon: ChartLine, description: "Trends and analysis" },
  { href: "/app/calendar", label: "Calendar", icon: CalendarDays, description: "Scheduled money events" },
  { href: "/app/insights", label: "Insights", icon: Lightbulb, description: "Explainable observations and forecasts" },
  { href: "/app/settings", label: "Settings", icon: Settings, description: "Preferences, categories, and data" },
];

export const NAV_LABELS_BY_HREF = new Map(NAV_ITEMS.map((item) => [item.href, item.label]));

/** Mobile bottom bar keeps five destinations; the rest live in the More sheet. */
export const MOBILE_PRIMARY_HREFS = [
  "/app",
  "/app/transactions",
  "/app/budgets",
  "/app/goals",
] as const;

export const ACCOUNT_ICON = ArrowLeftRight;
