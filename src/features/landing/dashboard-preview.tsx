import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  CalendarDays,
  ChartLine,
  ChartPie,
  LayoutDashboard,
  Lightbulb,
  Plus,
  ReceiptText,
  Repeat,
  Search,
  Settings,
  Target,
  Wallet,
} from "lucide-react";
import { formatMinor } from "@/lib/formatting/money";

const money = (minor: number) => formatMinor(minor, "BDT", { locale: "en-BD", numberFormat: "indian" });
const compact = (minor: number) => formatMinor(minor, "BDT", { locale: "en-IN", numberFormat: "indian" });

const NAV = [
  { label: "Dashboard", icon: LayoutDashboard, active: true },
  { label: "Transactions", icon: ReceiptText },
  { label: "Budgets", icon: ChartPie },
  { label: "Accounts", icon: Wallet },
  { label: "Recurring", icon: Repeat },
  { label: "Goals", icon: Target },
  { label: "Reports", icon: ChartLine },
  { label: "Insights", icon: Lightbulb },
];

const BAR_MONTHS = [
  { month: "Jul", income: 88, expense: 54 },
  { month: "Aug", income: 88, expense: 61 },
  { month: "Sep", income: 88, expense: 58 },
  { month: "Oct", income: 92, expense: 63 },
  { month: "Nov", income: 88, expense: 64 },
  { month: "Dec", income: 88, expense: 55 },
];

const CATEGORIES = [
  { name: "Housing", color: "#8A6D3B", amount: 19_500_00, share: 36 },
  { name: "Shopping", color: "#B83280", amount: 9_250_00, share: 17 },
  { name: "Groceries", color: "#5B7F3A", amount: 8_220_00, share: 15 },
  { name: "Food & Dining", color: "#C27A1A", amount: 5_520_00, share: 10 },
  { name: "Transportation", color: "#2B6CB0", amount: 3_000_00, share: 5 },
];

const BUDGETS = [
  { name: "Groceries", pct: 87, tone: "bg-warning", label: "Near limit", labelClass: "text-[color-mix(in_oklch,var(--warning),black_28%)] dark:text-warning" },
  { name: "Shopping", pct: 100, tone: "bg-destructive", label: "Over budget", labelClass: "text-destructive" },
  { name: "Overall monthly", pct: 78, tone: "bg-primary", label: "On track", labelClass: "text-success" },
];

const BILLS = [
  { name: "Netflix", when: "in 2 days", amount: 800_00 },
  { name: "Spotify Premium", when: "in 6 days", amount: 249_00 },
  { name: "Home internet", when: "in 9 days", amount: 1_200_00 },
];

const GOALS = [
  { name: "Emergency fund", pct: 32, saved: 48_000_00, target: 150_000_00, color: "#2F6F5E" },
  { name: "New laptop", pct: 21, saved: 30_000_00, target: 140_000_00, color: "#2B6CB0" },
];

/**
 * Static, server-rendered mock of the PocketLedger dashboard used on the
 * landing page. It mirrors the real layout and numbers from the "Salaried
 * employee" demo scenario instead of showing an unrelated stock image.
 */
export function DashboardPreview() {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_36px_90px_-42px_color-mix(in_oklch,var(--foreground)_45%,transparent)] ring-1 ring-foreground/5">
      {/* Browser chrome */}
      <div className="flex items-center gap-3 border-b border-border bg-muted/50 px-4 py-2.5">
        <div className="flex gap-1.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-foreground/15" />
          <span className="size-2.5 rounded-full bg-foreground/15" />
          <span className="size-2.5 rounded-full bg-foreground/15" />
        </div>
        <div className="mx-auto hidden w-full max-w-xs items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 py-1 text-[11px] text-muted-foreground sm:flex">
          <span className="size-2 rounded-full bg-primary/60" aria-hidden />
          pocketledger.local/app
        </div>
        <span className="ml-auto rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground sm:ml-0">
          Product preview · sample data
        </span>
      </div>

      <div className="flex bg-background" aria-hidden>
        {/* Sidebar */}
        <div className="hidden w-[172px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar p-3 md:flex">
          <div className="mb-4 flex items-center gap-2 px-1.5 pt-1">
            <span className="flex size-6 items-center justify-center rounded-[7px] bg-primary text-[10px] font-semibold text-primary-foreground">PL</span>
            <span className="text-xs font-semibold tracking-tight">
              Pocket<span className="font-normal text-muted-foreground">Ledger</span>
            </span>
          </div>
          <div className="space-y-0.5">
            {NAV.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className={
                    item.active
                      ? "flex items-center gap-2 rounded-md bg-sidebar-accent px-2 py-1.5 text-[11px] font-medium text-sidebar-accent-foreground"
                      : "flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] text-muted-foreground"
                  }
                >
                  <Icon className="size-3.5" />
                  {item.label}
                </div>
              );
            })}
          </div>
          <div className="mt-auto space-y-0.5 pt-4">
            <div className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] text-muted-foreground">
              <CalendarDays className="size-3.5" />
              Calendar
            </div>
            <div className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] text-muted-foreground">
              <Settings className="size-3.5" />
              Settings
            </div>
            <div className="mt-1 flex items-center gap-2 rounded-lg bg-sidebar-accent/50 px-2 py-1.5">
              <span className="flex size-5 items-center justify-center rounded-full bg-primary/10 text-[9px] font-semibold text-primary">RU</span>
              <div className="leading-tight">
                <p className="text-[10px] font-medium">Rumi</p>
                <p className="text-[9px] text-muted-foreground">Stored on device</p>
              </div>
            </div>
          </div>
        </div>

        {/* Main */}
        <div className="min-w-0 flex-1 p-3.5 sm:p-5">
          {/* Top bar */}
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-border/70 pb-3">
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium">Dashboard</span>
              <span className="hidden items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-[10px] text-muted-foreground sm:flex">
                <Search className="size-3" />
                Search or jump to…
                <kbd className="ml-4 rounded border border-border bg-muted px-1 text-[9px]">Ctrl K</kbd>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="rounded-md border border-border bg-card px-2 py-1 text-[10px] font-medium text-muted-foreground">This month</span>
              <span className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Plus className="size-3" />
              </span>
              <span className="relative flex size-5 items-center justify-center rounded-full text-muted-foreground">
                <Bell className="size-3.5" />
                <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary" />
              </span>
            </div>
          </div>

          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-[9.5px] font-medium tracking-[0.14em] text-muted-foreground uppercase">Friday, 18 December · This month</p>
              <p className="mt-0.5 text-lg font-semibold tracking-tight">Good morning, Rumi</p>
            </div>
            <div className="flex gap-1.5">
              <span className="rounded-md border border-border px-2.5 py-1 text-[10px] font-medium">Quick expense</span>
              <span className="rounded-md bg-primary px-2.5 py-1 text-[10px] font-medium text-primary-foreground">Add transaction</span>
            </div>
          </div>

          {/* Stat tiles */}
          <div className="mb-3 grid grid-cols-2 gap-2.5 xl:grid-cols-4">
            <div className="rounded-xl bg-primary p-3 text-primary-foreground xl:col-span-1">
              <div className="flex items-center justify-between">
                <span className="text-[9.5px] font-medium tracking-wide text-primary-foreground/70 uppercase">Total balance</span>
                <Wallet className="size-3.5 text-primary-foreground/80" />
              </div>
              <p className="tabular mt-1.5 text-lg leading-tight font-semibold tracking-tight">{money(269_380_00)}</p>
              <p className="mt-0.5 text-[9.5px] text-primary-foreground/75">Across 4 active accounts · ৳3,43,000 in BDT</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="flex items-center justify-between">
                <span className="text-[9.5px] font-medium tracking-wide text-muted-foreground uppercase">Income</span>
                <ArrowUpRight className="size-3.5 text-success" />
              </div>
              <p className="tabular mt-1.5 text-lg leading-tight font-semibold tracking-tight">{money(88_000_00)}</p>
              <p className="mt-0.5 text-[9.5px] text-muted-foreground">
                <span className="font-medium text-muted-foreground">No change</span> vs previous month
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="flex items-center justify-between">
                <span className="text-[9.5px] font-medium tracking-wide text-muted-foreground uppercase">Expenses</span>
                <ArrowDownLeft className="size-3.5 text-[var(--chart-4)]" />
              </div>
              <p className="tabular mt-1.5 text-lg leading-tight font-semibold tracking-tight">{money(54_560_00)}</p>
              <p className="mt-0.5 text-[9.5px] text-muted-foreground">
                <span className="font-medium text-success">↓ 14.8%</span> vs previous month
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="flex items-center justify-between">
                <span className="text-[9.5px] font-medium tracking-wide text-muted-foreground uppercase">Net cash flow</span>
                <Target className="size-3.5 text-muted-foreground" />
              </div>
              <p className="tabular mt-1.5 text-lg leading-tight font-semibold tracking-tight">{money(33_440_00)}</p>
              <p className="mt-0.5 text-[9.5px] text-muted-foreground">Savings rate 38% · transfers excluded</p>
            </div>
          </div>

          {/* Chart + categories */}
          <div className="mb-3 grid gap-2.5 lg:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-3.5 lg:col-span-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-medium">Spending overview</p>
                  <p className="text-[9.5px] text-muted-foreground">Income and net expenses · last 6 months</p>
                </div>
                <div className="flex gap-2 text-[9px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <span className="size-1.5 rounded-full bg-[var(--chart-1)]" /> Income
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="size-1.5 rounded-full bg-[var(--chart-4)]" /> Expenses
                  </span>
                </div>
              </div>
              <div className="relative mt-3 h-[132px]">
                <div className="pointer-events-none absolute inset-0 flex flex-col justify-between text-[8.5px] text-muted-foreground/70">
                  <div className="flex items-center gap-2"><span className="tabular w-8">{compact(100_000_00)}</span><span className="h-px flex-1 bg-border" /></div>
                  <div className="flex items-center gap-2"><span className="tabular w-8">{compact(50_000_00)}</span><span className="h-px flex-1 bg-border" /></div>
                  <div className="flex items-center gap-2"><span className="tabular w-8">0</span><span className="h-px flex-1 bg-border" /></div>
                </div>
                <div className="absolute inset-y-0 right-0 left-10 flex items-end justify-around gap-2">
                  {BAR_MONTHS.map((item) => (
                    <div key={item.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                      <div className="flex h-[110px] w-full items-end justify-center gap-1">
                        <span className="w-2.5 rounded-t bg-[var(--chart-1)] sm:w-3.5" style={{ height: `${item.income}%` }} />
                        <span className="w-2.5 rounded-t bg-[var(--chart-4)] sm:w-3.5" style={{ height: `${item.expense}%` }} />
                      </div>
                      <span className="text-[8.5px] text-muted-foreground">{item.month}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-3.5">
              <p className="text-[11px] font-medium">Where the money went</p>
              <p className="text-[9.5px] text-muted-foreground">Net spending by category · this month</p>
              <ul className="mt-3 space-y-2.5">
                {CATEGORIES.map((row) => (
                  <li key={row.name}>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <span className="size-2 rounded-full" style={{ backgroundColor: row.color }} />
                        {row.name}
                      </span>
                      <span className="tabular">{money(row.amount)}</span>
                    </div>
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${row.share}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Bottom widgets */}
          <div className="hidden gap-2.5 sm:grid sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-3.5">
              <p className="mb-2.5 text-[11px] font-medium">Budget progress</p>
              <ul className="space-y-2.5">
                {BUDGETS.map((budget) => (
                  <li key={budget.name}>
                    <div className="flex items-center justify-between text-[9.5px]">
                      <span className="font-medium">{budget.name}</span>
                      <span className={budget.labelClass}>{budget.label}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                      <span className={`block h-full rounded-full ${budget.tone}`} style={{ width: `${Math.min(100, budget.pct)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-border bg-card p-3.5">
              <p className="mb-2.5 text-[11px] font-medium">Upcoming payments</p>
              <ul className="space-y-2">
                {BILLS.map((bill) => (
                  <li key={bill.name} className="flex items-center justify-between gap-2 text-[10px]">
                    <span>
                      <span className="block font-medium">{bill.name}</span>
                      <span className="text-[9px] text-muted-foreground">Due {bill.when}</span>
                    </span>
                    <span className="tabular font-medium">{money(bill.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-border bg-card p-3.5">
              <p className="mb-2.5 text-[11px] font-medium">Savings goals</p>
              <ul className="space-y-2.5">
                {GOALS.map((goal) => (
                  <li key={goal.name}>
                    <div className="flex items-center justify-between text-[9.5px]">
                      <span className="font-medium">{goal.name}</span>
                      <span className="tabular text-muted-foreground">{goal.pct}%</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full" style={{ width: `${goal.pct}%`, backgroundColor: goal.color }} />
                    </div>
                    <p className="tabular mt-0.5 text-[9px] text-muted-foreground">
                      {money(goal.saved)} of {money(goal.target)}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
