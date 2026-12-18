import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  Check,
  CircleAlert,
  Clock,
  FileSpreadsheet,
  Lightbulb,
  Lock,
  Minus,
  Plus,
  ReceiptText,
  Repeat,
  ShieldCheck,
  Sparkles,
  Target,
  Wallet,
} from "lucide-react";
import { siteConfig } from "@/constants/site";
import { Logo } from "@/components/shared/logo";
import { LandingNav } from "@/features/landing/landing-nav";
import { DashboardPreview } from "@/features/landing/dashboard-preview";
import { ProductWalkthrough } from "@/features/landing/product-walkthrough";

export const metadata: Metadata = {
  title: "PocketLedger — Your money deserves a clearer picture",
  description:
    "Track spending, build better budgets, manage recurring bills, and make smarter financial decisions in a local-first workspace. Explore the interactive demo — no sign-up required.",
};

const PROBLEMS = [
  "Small daily purchases go unrecorded until the balance feels like a mystery.",
  "Money is spread across cash, bank accounts, cards, and wallets with no single view.",
  "Monthly budgets are set once and never checked until the month is already over.",
  "Subscriptions renew quietly and bills arrive as a surprise.",
  "Overspending is only obvious after the fact.",
  "Bank statements are long files nobody wants to organize by hand.",
];

const SOLUTIONS = [
  { title: "One clear ledger", text: "Every account, expense, income entry, refund, and transfer in a single workspace with real balances." },
  { title: "Plain-language math", text: "Savings rate, net cash flow, and budget usage each show exactly how they were calculated." },
  { title: "Money you can see coming", text: "Anchored recurring schedules, reminders, and a transparent month-end forecast." },
  { title: "Decisions, not dashboards", text: "Rule-based insights link straight to the transactions and budgets behind them." },
];

const FAQS = [
  {
    q: "Where is my financial data stored?",
    a: "Everything lives in your browser’s IndexedDB database on this device, with a few interface preferences in localStorage. There is no PocketLedger server and nothing is uploaded. Note that browser storage is not encrypted for you — anyone using this browser profile can read it, and clearing site data removes it — so export a JSON backup from Settings → Data when it matters.",
  },
  {
    q: "How does CSV import work? Are my files uploaded?",
    a: "No. Your file is read and parsed entirely in the browser. The wizard previews the rows, suggests a mapping for each column (which you can change), supports common date formats and debit/credit or signed-amount layouts, flags possible duplicates, and only writes to your ledger in a single transaction when you confirm. Ambiguous dates like 03/04/2026 are never guessed — you pick the format.",
  },
  {
    q: "Does PocketLedger connect to my real bank?",
    a: "No. The default app is frontend-only, so “Connect demo bank” adds clearly labelled simulated institutions and sample transactions — no login, no credentials, no network call. A real Plaid integration requires secure server endpoints for Link tokens, token exchange, and transaction sync; that provider is deliberately disabled and documented rather than faked.",
  },
  {
    q: "How are budgets, transfers, and refunds calculated?",
    a: "Transfers between your own accounts never count as income or spending. Budgets count only expenses in the matching category and date window, minus refunds filed under that category; income and transfers are ignored. Refunds reduce net expenses everywhere. Amounts are stored as integer minor units (for example paisa) to avoid floating-point drift.",
  },
  {
    q: "Which currencies are supported?",
    a: "BDT, USD, EUR, GBP, INR, CAD, and AUD, with your choice of base currency plus locale, date, and number grouping formats. Different currencies are never added at face value: you enter manual exchange rates, or the app shows each currency separately. No live rates are fetched or invented.",
  },
  {
    q: "Can I export or move my data?",
    a: "Yes. Export all, filtered, or selected transactions as CSV, export a monthly summary, download a complete JSON backup, and restore it later (validated before anything is replaced). You can also switch between four realistic demo scenarios or reset everything from Settings → Data.",
  },
  {
    q: "Is this a real product or a portfolio project?",
    a: "It is a portfolio-grade frontend engineering project built as a complete, working product: local-first persistence, real CRUD, tested financial calculations, accessible charts, responsive layouts, and honest limitations. The demo data is fictional and no real bank is connected. This is a public portfolio demo hosted on GitHub Pages: please do not enter real bank credentials, card numbers, or other sensitive banking information.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <LandingNav />

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="paper-grid mask-fade-b pointer-events-none absolute inset-x-0 top-0 h-[520px] opacity-70" aria-hidden />
          <div className="relative mx-auto w-full max-w-6xl px-5 pt-12 sm:px-8 sm:pt-16 lg:pt-20">
            <div className="mx-auto max-w-3xl text-center">
              <p className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
                <span className="size-1.5 rounded-full bg-primary" aria-hidden />
                Personal finance, without the noise
              </p>
              <h1 className="font-display mt-6 text-[44px] leading-[1.02] tracking-tight text-balance sm:text-[62px] lg:text-[74px]">
                Your money deserves a <em className="text-primary">clearer picture.</em>
              </h1>
              <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                Track spending, build better budgets, manage recurring bills, and make smarter financial decisions from one beautifully organized workspace.
              </p>
              <div className="mt-8 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
                <Link
                  href="/app"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-6 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
                >
                  Explore Demo
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
                <a
                  href="#product-tour"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-border bg-card px-6 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  See how it works
                </a>
              </div>
              <p className="mt-4 text-xs text-muted-foreground">
                Local-first · No bank login · Starts with a guided setup and optional sample data
              </p>
              <p className="mx-auto mt-2 max-w-xl text-[11px] leading-relaxed text-muted-foreground">
                Portfolio demo: please do not enter real bank credentials, card numbers, or other sensitive banking information.
              </p>
            </div>

            <div className="relative mt-12 sm:mt-16">
              <DashboardPreview />
              <p className="mt-3 text-center text-[11px] text-muted-foreground">
                Illustrative preview of the real dashboard using numbers from the “Salaried employee” demo scenario.
              </p>
            </div>
          </div>
        </section>

        {/* Product facts */}
        <section aria-label="PocketLedger at a glance" className="mx-auto mt-14 w-full max-w-6xl px-5 sm:px-8">
          <dl className="grid grid-cols-2 gap-y-6 border-y border-border py-7 text-center lg:grid-cols-4">
            {[
              { value: "4", label: "Demo scenarios: student, salaried, freelancer, household" },
              { value: "7", label: "Currencies with localized formatting and manual rates" },
              { value: "5,000", label: "Rows per CSV import, validated before a single write" },
              { value: "0", label: "Network requests needed to run your ledger" },
            ].map((fact) => (
              <div key={fact.label} className="px-3">
                <dt className="font-display text-4xl leading-none tracking-tight sm:text-5xl">{fact.value}</dt>
                <dd className="mx-auto mt-2 max-w-[220px] text-xs leading-relaxed text-muted-foreground">{fact.label}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Problem & solution */}
        <section id="product" className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 py-20 sm:px-8 sm:py-24">
          <div className="max-w-2xl">
            <p className="text-[11px] font-medium tracking-[0.18em] text-primary uppercase">The problem</p>
            <h2 className="font-display mt-3 text-[34px] leading-[1.08] tracking-tight text-balance sm:text-[46px]">
              Money is hard to see when it lives in ten places.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
              Most people are not careless with money — they are simply missing a clear view. PocketLedger replaces scattered notes and guesswork with one calm
              workspace where every number can be traced back to a real entry.
            </p>
          </div>

          <div className="mt-10 grid gap-8 lg:grid-cols-2 lg:gap-12">
            <div>
              <h3 className="mb-4 text-sm font-medium text-muted-foreground">What usually happens</h3>
              <ul className="space-y-3.5">
                {PROBLEMS.map((problem) => (
                  <li key={problem} className="flex gap-3 text-[15px] leading-relaxed text-muted-foreground">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                      <Minus className="size-3" aria-hidden />
                    </span>
                    {problem}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
              <h3 className="mb-5 text-sm font-medium text-muted-foreground">What changes with PocketLedger</h3>
              <ul className="space-y-5">
                {SOLUTIONS.map((item, index) => (
                  <li key={item.title} className="flex gap-4">
                    <span className="tabular flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <p className="text-[15px] font-medium">{item.title}</p>
                      <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{item.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 border-y border-border bg-muted/30">
          <div className="mx-auto w-full max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
            <div className="max-w-2xl">
              <p className="text-[11px] font-medium tracking-[0.18em] text-primary uppercase">Features</p>
              <h2 className="font-display mt-3 text-[34px] leading-[1.08] tracking-tight text-balance sm:text-[46px]">
                Built for the way you actually spend.
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
                A smaller set of complete, reliable features — each one functional end to end, not a decorative button on a mockup.
              </p>
            </div>

            <div className="mt-10 grid gap-4 lg:grid-cols-12">
              {/* Expense tracking */}
              <article className="rounded-2xl border border-border bg-card p-6 lg:col-span-7">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <ReceiptText className="size-4 text-primary" aria-hidden />
                  Expense tracking
                </div>
                <h3 className="mt-3 text-xl font-semibold tracking-tight">A ledger that keeps up with real life</h3>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
                  Expenses, income, refunds, and transfers with notes, tags, categories, and accounts. Search, filter, sort, paginate, bulk categorize, and undo
                  destructive actions.
                </p>
                <div className="mt-5 overflow-hidden rounded-xl border border-border">
                  {[
                    { name: "Weekly groceries", meta: "Shwapno · Groceries · Today", amount: "−৳2,450", positive: false },
                    { name: "Monthly salary", meta: "Demo Employer · Salary · 1 Dec", amount: "+৳88,000", positive: true },
                    { name: "Move to savings", meta: "Checking → Savings · Transfer", amount: "−৳8,000", positive: false },
                  ].map((row) => (
                    <div key={row.name} className="flex items-center justify-between gap-3 border-b border-border/70 px-3.5 py-2.5 text-sm last:border-b-0">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{row.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{row.meta}</p>
                      </div>
                      <span className={`tabular shrink-0 text-sm font-semibold ${row.positive ? "text-success" : ""}`}>{row.amount}</span>
                    </div>
                  ))}
                </div>
              </article>

              {/* Rule-based categorization */}
              <article className="rounded-2xl border border-border bg-card p-6 lg:col-span-5">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Sparkles className="size-4 text-primary" aria-hidden />
                  Automated categorization
                </div>
                <h3 className="mt-3 text-xl font-semibold tracking-tight">Rules, not a black box</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Your own deterministic keyword rules suggest a category as you type — and always say why. There is no AI guessing at your finances.
                </p>
                <div className="mt-5 space-y-2">
                  {[
                    { merchant: "Uber", category: "Transportation", reason: "merchant contains “uber”" },
                    { merchant: "Netflix", category: "Subscriptions", reason: "merchant contains “netflix”" },
                    { merchant: "DPDC Electricity", category: "Utilities", reason: "description contains “electricity”" },
                  ].map((rule) => (
                    <div key={rule.merchant} className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                      <span className="font-medium">{rule.merchant}</span>
                      <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">{rule.category}</span>
                      <span className="ml-auto text-muted-foreground">{rule.reason}</span>
                    </div>
                  ))}
                </div>
              </article>

              {/* Budgets */}
              <article className="rounded-2xl border border-border bg-card p-6 lg:col-span-4">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Wallet className="size-4 text-primary" aria-hidden />
                  Budget planning
                </div>
                <h3 className="mt-3 text-lg font-semibold tracking-tight">Honest budget math</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Monthly, weekly, or custom limits with configurable warnings. Refunds reduce spending; income and transfers never count.
                </p>
                <div className="mt-5 space-y-3">
                  {[
                    { name: "Groceries", pct: 87, bar: "bg-warning", label: "87% · near limit" },
                    { name: "Shopping", pct: 100, bar: "bg-destructive", label: "116% · over limit" },
                    { name: "Overall", pct: 78, bar: "bg-primary", label: "78% · on track" },
                  ].map((row) => (
                    <div key={row.name}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium">{row.name}</span>
                        <span className="tabular text-muted-foreground">{row.label}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                        <span className={`block h-full rounded-full ${row.bar}`} style={{ width: `${Math.min(100, row.pct)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </article>

              {/* Recurring */}
              <article className="rounded-2xl border border-border bg-card p-6 lg:col-span-4">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Repeat className="size-4 text-primary" aria-hidden />
                  Subscription monitoring
                </div>
                <h3 className="mt-3 text-lg font-semibold tracking-tight">No more surprise renewals</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Weekly to yearly and custom intervals, calculated per month and per year from the real schedule — plus what-if cancellation estimates.
                </p>
                <ul className="mt-5 space-y-2.5">
                  {[
                    { name: "Netflix", due: "Due in 2 days", tone: "bg-info" },
                    { name: "Spotify Premium", due: "Due in 6 days", tone: "bg-foreground/30" },
                    { name: "Home internet", due: "Due in 9 days", tone: "bg-foreground/30" },
                    { name: "Apartment rent", due: "Due 5 Jan", tone: "bg-foreground/30" },
                  ].map((item) => (
                    <li key={item.name} className="flex items-center gap-2.5 text-xs">
                      <span className={`size-2 shrink-0 rounded-full ${item.tone}`} aria-hidden />
                      <span className="font-medium">{item.name}</span>
                      <span className="ml-auto text-muted-foreground">{item.due}</span>
                    </li>
                  ))}
                </ul>
              </article>

              {/* Goals */}
              <article className="rounded-2xl border border-border bg-card p-6 lg:col-span-4">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Target className="size-4 text-primary" aria-hidden />
                  Savings goals
                </div>
                <h3 className="mt-3 text-lg font-semibold tracking-tight">Progress you can trace</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Each goal grows only from its own contribution ledger, with required monthly amounts and projected completion dates.
                </p>
                <div className="mt-5 space-y-4">
                  {[
                    { name: "Emergency fund", saved: "৳48,000", target: "৳150,000", pct: 32 },
                    { name: "New laptop", saved: "৳30,000", target: "৳140,000", pct: 21 },
                    { name: "Cox’s Bazar trip", saved: "৳8,000", target: "৳30,000", pct: 27 },
                  ].map((goal) => (
                    <div key={goal.name}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium">{goal.name}</span>
                        <span className="tabular font-medium">{goal.pct}%</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                        <span className="block h-full rounded-full bg-primary" style={{ width: `${goal.pct}%` }} />
                      </div>
                      <p className="tabular mt-1 text-[11px] text-muted-foreground">
                        {goal.saved} of {goal.target}
                      </p>
                    </div>
                  ))}
                </div>
              </article>

              {/* CSV import */}
              <article className="rounded-2xl border border-border bg-card p-6 lg:col-span-5">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <FileSpreadsheet className="size-4 text-primary" aria-hidden />
                  CSV import
                </div>
                <h3 className="mt-3 text-lg font-semibold tracking-tight">A wizard, not a blind upload</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Upload, preview, map columns, normalize, review duplicates, import atomically, then download an error report for anything skipped.
                </p>
                <ol className="mt-5 space-y-2">
                  {[
                    { step: "Upload", note: "extension, size, empty-file checks" },
                    { step: "Map columns", note: "auto-suggested, fully editable" },
                    { step: "Pick date format", note: "ambiguous dates are never guessed" },
                    { step: "Review duplicates", note: "skip, import all, or choose each row" },
                    { step: "Import & report", note: "one transaction; errors downloadable" },
                  ].map((item, index) => (
                    <li key={item.step} className="flex items-center gap-3 text-xs">
                      <span className="tabular flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground">{index + 1}</span>
                      <span className="font-medium">{item.step}</span>
                      <span className="ml-auto hidden text-right text-muted-foreground sm:block">{item.note}</span>
                    </li>
                  ))}
                </ol>
              </article>

              {/* Reports & insights */}
              <article className="rounded-2xl border border-border bg-card p-6 lg:col-span-7">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Lightbulb className="size-4 text-primary" aria-hidden />
                  Financial insights &amp; reports
                </div>
                <h3 className="mt-3 text-xl font-semibold tracking-tight">Answers you can trace back to the numbers</h3>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
                  Seven report sections and a deterministic insights engine. Every observation expands to show its formula and figures — and is left out entirely
                  when the data is not there.
                </p>
                <div className="mt-5 grid gap-3 sm:grid-cols-[1.1fr_1fr]">
                  <div className="rounded-xl border border-border p-3.5">
                    <div className="flex items-start gap-2.5">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-warning/15 text-[color-mix(in_oklch,var(--warning),black_25%)] dark:text-warning">
                        <CircleAlert className="size-3.5" aria-hidden />
                      </span>
                      <div>
                        <p className="text-xs font-medium">Food &amp; Dining is up 18%</p>
                        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                          ৳5,520 vs ৳4,680 previous period. Change = (5,520 − 4,680) ÷ 4,680 × 100 = +18.0%.
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="rounded-xl border border-border p-3.5">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>Net cash flow</span>
                      <span className="tabular">Nov → Dec</span>
                    </div>
                    <div className="mt-2 flex h-20 items-end gap-1.5" aria-hidden>
                      {[35, 48, 42, 55, 38, 62, 50, 70, 58, 76, 64, 82].map((height, index) => (
                        <span key={index} className={`flex-1 rounded-t ${index % 3 === 0 ? "bg-[var(--chart-1)]" : "bg-primary/25"}`} style={{ height: `${height}%` }} />
                      ))}
                    </div>
                    <p className="mt-2 text-[11px] text-muted-foreground">Transfers excluded · refunds netted</p>
                  </div>
                </div>
              </article>

              {/* Privacy wide */}
              <article className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8 lg:col-span-12">
                <div className="flex max-w-2xl gap-4">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <ShieldCheck className="size-5" aria-hidden />
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold tracking-tight">Privacy-first local storage — with honest limits</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                      Your ledger is kept in this browser with IndexedDB and never leaves the device. Browser storage is not automatically encrypted, and demo
                      bank connections are always labelled as simulated. No fake security badges, no imagined certifications.
                    </p>
                  </div>
                </div>
                <a
                  href="#privacy"
                  className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  Read the privacy details <ArrowRight className="size-4" aria-hidden />
                </a>
              </article>
            </div>
          </div>
        </section>

        {/* Product demonstration */}
        <section id="product-tour" className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 py-20 sm:px-8 sm:py-24">
          <div className="mb-10 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="text-[11px] font-medium tracking-[0.18em] text-primary uppercase">Product tour</p>
              <h2 className="font-display mt-3 text-[34px] leading-[1.08] tracking-tight text-balance sm:text-[46px]">
                From a quick expense to a clear decision.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              Follow one purchase through PocketLedger: capture it in seconds, organize statements, plan the month, and see exactly what the numbers say.
            </p>
          </div>
          <ProductWalkthrough />
        </section>

        {/* Privacy */}
        <section id="privacy" className="scroll-mt-20 px-5 sm:px-8">
          <div className="mx-auto w-full max-w-6xl">
            <div className="overflow-hidden rounded-[28px] bg-foreground text-background">
              <div className="grid gap-10 p-7 sm:p-12 lg:grid-cols-[1fr_1.1fr] lg:gap-14">
                <div className="space-y-5">
                  <p className="text-[11px] font-medium tracking-[0.18em] text-background/60 uppercase">Privacy &amp; trust</p>
                  <h2 className="font-display text-[34px] leading-[1.06] tracking-tight text-balance sm:text-[44px]">
                    Private by architecture. <em className="text-background/70">Honest about limits.</em>
                  </h2>
                  <p className="max-w-md text-sm leading-relaxed text-background/70">
                    PocketLedger is local-first: there is no backend to breach because there is no backend. That also means you are responsible for backing up
                    the data stored in this browser — a reality we would rather explain than hide.
                  </p>
                  <Link
                    href="/docs"
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-background/25 px-4 text-sm font-medium text-background transition-colors hover:bg-background/10 focus-visible:ring-2 focus-visible:ring-background focus-visible:outline-none"
                  >
                    Read the technical docs
                    <ArrowUpRight className="size-4" aria-hidden />
                  </Link>
                </div>

                <ul className="grid gap-4 sm:grid-cols-2">
                  {[
                    {
                      icon: Lock,
                      title: "Stored in this browser",
                      text: "Accounts, transactions, budgets, goals, and preferences live in IndexedDB and localStorage on this device. No analytics, no remote error logs, no uploads.",
                    },
                    {
                      icon: ShieldCheck,
                      title: "Not encrypted by magic",
                      text: "Browser storage is not automatically encrypted. PocketLedger never claims bank-grade security or fake certifications — anyone using this browser profile can read the data.",
                    },
                    {
                      icon: Sparkles,
                      title: "Simulated stays labelled",
                      text: "Demo institutions, sample scenarios, and manual exchange rates are clearly marked. Connecting a demo bank never says a real bank was connected.",
                    },
                    {
                      icon: Check,
                      title: "Real bank sync needs a server",
                      text: "Plaid Link tokens, token exchange, and transaction sync belong in secure server routes. That provider ships disabled and documented — never faked in the browser.",
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.title} className="rounded-2xl border border-background/15 bg-background/[0.04] p-5">
                        <Icon className="mb-3 size-4 text-background/80" aria-hidden />
                        <h3 className="text-sm font-medium text-background">{item.title}</h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-background/65">{item.text}</p>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* About the build */}
        <section id="about" className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 py-20 sm:px-8 sm:py-24">
          <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
            <div>
              <p className="text-[11px] font-medium tracking-[0.18em] text-primary uppercase">About the project</p>
              <h2 className="font-display mt-3 text-[34px] leading-[1.08] tracking-tight text-balance sm:text-[44px]">
                Built like production, <em>not like a demo.</em>
              </h2>
              <div className="mt-5 space-y-4 text-[15px] leading-relaxed text-muted-foreground">
                <p>
                  PocketLedger is a frontend engineering portfolio project designed to be judged on correctness as much as looks. The financial engine is a set
                  of pure, unit-tested functions over integer minor units: transfers never inflate income, refunds reduce net spending, and currencies are never
                  added without a rate you supplied.
                </p>
                <p>
                  The interface is built with Next.js App Router, React, strict TypeScript, Tailwind CSS, Radix-based components, Dexie over IndexedDB, Zod
                  validation, and Recharts — chosen deliberately, with every chart backed by an accessible data summary and an honest empty state.
                </p>
                <p>
                  Persistence, backup, and CSV import are handled as data-integrity problems: atomic transactions, validated restores, duplicate detection, and
                  undo for destructive edits. The same care goes into the small things — keyboard shortcuts, reduced motion, and layouts that work from 320px
                  up.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <dl className="grid grid-cols-2 gap-3">
                {[
                  { value: "150+", label: "unit, repository & component tests" },
                  { value: "12", label: "IndexedDB tables with zod validation" },
                  { value: "7", label: "report sections plus insights & forecast" },
                  { value: "0", label: "runtime network calls or secrets" },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-2xl border border-border bg-card p-5">
                    <dt className="font-display text-4xl leading-none tracking-tight">{stat.value}</dt>
                    <dd className="mt-2 text-xs leading-relaxed text-muted-foreground">{stat.label}</dd>
                  </div>
                ))}
              </dl>
              <div className="rounded-2xl border border-border bg-card p-5">
                <p className="text-sm font-medium">Read the engineering notes</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Architecture, data model, financial calculation rules, CSV import design, testing strategy, and known limitations are documented in the
                  repository.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href="/docs" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90">
                    Documentation hub <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                  <a
                    href={siteConfig.links.github}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3.5 text-xs font-medium transition-colors hover:bg-muted"
                  >
                    GitHub repository <ArrowUpRight className="size-3.5" aria-hidden />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 border-t border-border bg-muted/30">
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <p className="text-[11px] font-medium tracking-[0.18em] text-primary uppercase">FAQ</p>
              <h2 className="font-display mt-3 text-[34px] leading-[1.08] tracking-tight text-balance sm:text-[44px]">
                Good questions, straight answers.
              </h2>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
                If something is simulated, limited, or requires more infrastructure, it is written down here and in the docs — not hidden behind a badge.
              </p>
              <div className="mt-6 hidden items-center gap-2 text-xs text-muted-foreground lg:flex">
                <Clock className="size-3.5" aria-hidden />
                The guided demo takes about a minute to enter.
              </div>
            </div>
            <div className="border-t border-border">
              {FAQS.map((faq) => (
                <details key={faq.q} className="group border-b border-border py-5">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-4 text-[15px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
                    {faq.q}
                    <Plus className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-45" aria-hidden />
                  </summary>
                  <p className="mt-3 pr-4 text-sm leading-relaxed text-muted-foreground">{faq.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="relative overflow-hidden">
          <div className="paper-grid mask-fade-b pointer-events-none absolute inset-0 opacity-60" aria-hidden />
          <div className="relative mx-auto w-full max-w-3xl px-5 py-24 text-center sm:px-8 sm:py-28">
            <p className="text-[11px] font-medium tracking-[0.18em] text-primary uppercase">Start exploring</p>
            <h2 className="font-display mt-4 text-[38px] leading-[1.04] tracking-tight text-balance sm:text-[54px]">
              Take control of your money. <em className="text-primary">One clear decision at a time.</em>
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
              Open the demo, answer a few setup questions, and load a realistic sample workspace — or start empty with your own numbers. No sign-up, no bank
              login, nothing leaves your browser.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
              <Link
                href="/app"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-7 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
              >
                Explore Demo
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link
                href="/docs"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                Browse documentation
              </Link>
            </div>
            <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <Bell className="size-3.5" aria-hidden />
              In-app reminders by default · browser notifications only if you opt in
            </p>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-card">
        <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8">
          <div className="grid gap-10 md:grid-cols-[1.3fr_1fr_1fr_1fr]">
            <div className="space-y-3">
              <Logo />
              <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
                {siteConfig.tagline} A local-first personal finance workspace built as a portfolio-grade frontend project.
              </p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Portfolio demo — please do not enter real bank credentials, card numbers, or other sensitive banking information. Demo data is fictional; no real
                bank connections.
              </p>
            </div>
            <div>
              <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">Product</p>
              <ul className="mt-3 space-y-2 text-sm">
                <li><Link href="/app" className="text-muted-foreground hover:text-foreground">Dashboard</Link></li>
                <li><Link href="/app/transactions" className="text-muted-foreground hover:text-foreground">Transactions</Link></li>
                <li><Link href="/app/budgets" className="text-muted-foreground hover:text-foreground">Budgets</Link></li>
                <li><Link href="/app/reports" className="text-muted-foreground hover:text-foreground">Reports</Link></li>
                <li><Link href="/app/calendar" className="text-muted-foreground hover:text-foreground">Calendar</Link></li>
              </ul>
            </div>
            <div>
              <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">Documentation</p>
              <ul className="mt-3 space-y-2 text-sm">
                <li><Link href="/docs" className="text-muted-foreground hover:text-foreground">Docs hub</Link></li>
                <li><a href={`${siteConfig.links.github}/blob/main/README.md`} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground">README</a></li>
                <li><a href={`${siteConfig.links.github}/blob/main/docs/ARCHITECTURE.md`} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground">Architecture</a></li>
                <li><a href={`${siteConfig.links.github}/blob/main/docs/FINANCIAL_CALCULATIONS.md`} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground">Financial calculations</a></li>
                <li><a href={`${siteConfig.links.github}/blob/main/docs/TESTING.md`} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground">Testing</a></li>
              </ul>
            </div>
            <div>
              <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">Project</p>
              <ul className="mt-3 space-y-2 text-sm">
                <li><Link href="/privacy" className="text-muted-foreground hover:text-foreground">Privacy</Link></li>
                <li><a href="#about" className="text-muted-foreground hover:text-foreground">About the build</a></li>
                <li><a href={siteConfig.links.github} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground">GitHub repository</a></li>
                {siteConfig.links.portfolio ? (
                  <li><a href={siteConfig.links.portfolio} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground">Portfolio</a></li>
                ) : null}
                <li><a href={`${siteConfig.links.github}/issues`} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground">Issues &amp; feedback</a></li>
              </ul>
            </div>
          </div>
          <div className="mt-10 flex flex-col gap-2 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} PocketLedger. Built with Next.js, TypeScript, Dexie, and Recharts.</p>
            <p>Frontend portfolio project · local-first by design · no fabricated metrics</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
