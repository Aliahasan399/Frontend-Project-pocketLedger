"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { startOfMonth } from "date-fns";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FilePlus2,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  Upload,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { useIsClient } from "@/hooks/use-is-client";
import { useAppData } from "@/hooks/use-app-data";
import { CURRENCY_META, DATE_FORMAT_OPTIONS, FIRST_DAY_OPTIONS, LOCALE_OPTIONS } from "@/constants/currencies";
import { DEFAULT_CATEGORIES } from "@/constants/categories";
import { CURRENCIES, type CurrencyCode, type DateFormatPreference, type NumberFormatPreference, type ThemePreference } from "@/types/domain";
import { DEMO_SCENARIOS, type DemoScenarioId } from "@/lib/seed/scenarios";
import { loadDemoScenario, loadEmptyWorkspace } from "@/lib/seed/load";
import { createBudget } from "@/lib/repositories/budgets";
import { parseAmountInput } from "@/lib/formatting/money";
import { toIsoDate, todayIso } from "@/lib/formatting/date";
import { errorMessage } from "@/lib/errors";
import { applyTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FieldError, IconGlyph, ProgressBar } from "@/components/shared/atoms";
import { ThemeSegmented } from "@/components/shared/theme-controls";
import { LogoMark } from "@/components/shared/logo";

const STEPS = ["Welcome", "Preferences", "Income", "Budget", "Data source", "Finish"] as const;

type DataSource = "demo" | "csv" | "empty";

function OnboardingSkeleton() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background" aria-busy="true">
      <div className="h-96 w-full max-w-md animate-pulse rounded-2xl bg-muted" />
    </div>
  );
}

export function OnboardingWizard() {
  const isClient = useIsClient();
  const data = useAppData();
  const router = useRouter();
  const idPrefix = useId();

  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Preferences
  const [displayName, setDisplayName] = useState("");
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>("BDT");
  const [locale, setLocale] = useState("en-BD");
  const [dateFormat, setDateFormat] = useState<DateFormatPreference>("dd/MM/yyyy");
  const [numberFormat, setNumberFormat] = useState<NumberFormatPreference>("indian");
  const [numberFormatTouched, setNumberFormatTouched] = useState(false);
  const [firstDayOfWeek, setFirstDayOfWeek] = useState<string>("0");
  const [theme, setTheme] = useState<ThemePreference>("system");
  const timezone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dhaka";
    } catch {
      return "Asia/Dhaka";
    }
  }, []);

  // Income & budget
  const [monthlyIncome, setMonthlyIncome] = useState("");
  const [irregularIncome, setIrregularIncome] = useState(false);
  const [budgetEnabled, setBudgetEnabled] = useState(true);
  const [budgetCategoryId, setBudgetCategoryId] = useState("cat-food-dining");
  const [budgetAmount, setBudgetAmount] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ income?: string; budget?: string }>({});

  // Data source
  const [source, setSource] = useState<DataSource>("demo");
  const [scenarioId, setScenarioId] = useState<DemoScenarioId>("salaried");

  const alreadyOnboarded = data?.preferences.onboardingCompleted ?? false;

  useEffect(() => {
    if (isClient && alreadyOnboarded) {
      router.replace("/app");
    }
  }, [isClient, alreadyOnboarded, router]);

  if (!isClient) return <OnboardingSkeleton />;

  if (alreadyOnboarded) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background text-center">
        <LoaderCircle className="size-5 animate-spin text-primary" aria-hidden />
        <p className="text-sm text-muted-foreground">Opening your workspace…</p>
      </div>
    );
  }

  const expenseCategories = DEFAULT_CATEGORIES.filter((category) => category.type === "expense");
  const selectedScenario = DEMO_SCENARIOS.find((scenario) => scenario.id === scenarioId);
  const currencyFormat = CURRENCY_META[baseCurrency].defaultNumberFormat;

  const goNext = () => {
    setError(null);
    if (step === 2) {
      // Optional monthly income estimate.
      const errs: typeof fieldErrors = {};
      if (monthlyIncome.trim()) {
        const parsed = parseAmountInput(monthlyIncome);
        if (parsed === null || parsed < 0) errs.income = "Enter a valid positive amount or leave it empty";
      }
      setFieldErrors(errs);
      if (Object.keys(errs).length > 0) return;
    }
    if (step === 3 && source !== "demo" && budgetEnabled && budgetAmount.trim()) {
      const parsed = parseAmountInput(budgetAmount);
      if (parsed === null || parsed <= 0) {
        setFieldErrors({ budget: "Enter a budget limit greater than zero, or switch the budget off" });
        return;
      }
    }
    setFieldErrors({});
    setStep((value) => Math.min(STEPS.length - 1, value + 1));
  };

  const goBack = () => {
    setError(null);
    setFieldErrors({});
    setStep((value) => Math.max(0, value - 1));
  };

  const applyPreferences = async (prefsPatch: Parameters<typeof loadDemoScenario>[1]) => {
    if (source === "demo") {
      await loadDemoScenario(scenarioId, prefsPatch);
    } else {
      await loadEmptyWorkspace(prefsPatch);
    }
  };

  const finish = async () => {
    setError(null);
    setSubmitting(true);
    try {
      let incomeMinor: number | null = null;
      if (monthlyIncome.trim()) {
        const parsed = parseAmountInput(monthlyIncome);
        if (parsed !== null && parsed >= 0) incomeMinor = parsed;
      }
      const prefsPatch = {
        displayName: displayName.trim(),
        baseCurrency,
        locale,
        dateFormat,
        numberFormat,
        firstDayOfWeek: Number(firstDayOfWeek) as 0 | 1 | 6,
        timezone,
        theme,
        reducedMotion: "system" as const,
        monthlyIncomeEstimateMinor: incomeMinor,
        irregularIncome,
        onboardingCompleted: true,
      };

      await applyPreferences(prefsPatch);

      // Initial monthly budget for non-demo workspaces when the user provided one.
      if (source !== "demo" && budgetEnabled && budgetAmount.trim()) {
        const amountMinor = parseAmountInput(budgetAmount);
        if (amountMinor !== null && amountMinor > 0) {
          const category = expenseCategories.find((item) => item.id === budgetCategoryId);
          await createBudget({
            name: budgetCategoryId === "overall" ? "Overall monthly spending" : (category?.name ?? "Monthly budget"),
            amountMinor,
            currency: baseCurrency,
            categoryId: budgetCategoryId === "overall" ? null : budgetCategoryId,
            period: "monthly",
            startDate: toIsoDate(startOfMonth(new Date())),
            endDate: null,
            warningThreshold: 80,
          });
        }
      }

      applyTheme(theme);
      toast.success("You're all set", {
        description:
          source === "demo"
            ? `${selectedScenario?.name ?? "Sample"} demo data is ready to explore.`
            : source === "csv"
              ? "Workspace created. The CSV import wizard opens next."
              : "Empty workspace created with default categories and starter rules.",
      });
      router.replace(source === "csv" ? "/app/transactions?import=1" : "/app");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      toast.error(errorMessage(err));
      setSubmitting(false);
    }
  };

  const exploreDemoDirectly = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await loadDemoScenario("salaried", { onboardingCompleted: true });
      toast.success("Demo workspace loaded", { description: "A realistic sample ledger is ready. You can change preferences any time in Settings." });
      router.replace("/app");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  };

  const selectCurrency = (code: CurrencyCode) => {
    setBaseCurrency(code);
    if (!numberFormatTouched) setNumberFormat(CURRENCY_META[code].defaultNumberFormat);
    if (code !== "BDT" && locale === "en-BD") setLocale("en-US");
    if (code === "BDT" && locale === "en-US") setLocale("en-BD");
  };

  const selectTheme = (next: ThemePreference) => {
    setTheme(next);
    applyTheme(next);
  };

  const id = (name: string) => `${idPrefix}-${name}`;

  return (
    <div className="flex min-h-dvh bg-background text-foreground">
      {/* Editorial panel */}
      <aside className="relative hidden w-[42%] max-w-[520px] shrink-0 flex-col justify-between overflow-hidden bg-primary p-10 text-primary-foreground lg:flex">
        <div className="paper-grid absolute inset-0 opacity-[0.08]" aria-hidden />
        <div className="relative flex items-center gap-2.5">
          <LogoMark className="bg-primary-foreground text-primary" />
          <span className="text-[17px] leading-none font-semibold tracking-tight">
            Pocket<span className="font-normal text-primary-foreground/70">Ledger</span>
          </span>
        </div>

        <div className="relative space-y-6">
          <p className="font-display text-[44px] leading-[1.05] tracking-tight text-balance">
            Take control of your money.
            <br />
            <em className="text-primary-foreground/75">One clear decision at a time.</em>
          </p>
          <ul className="space-y-3 text-sm leading-relaxed text-primary-foreground/80">
            {[
              "Accounts, budgets, bills, goals, and reports in one calm workspace.",
              "Your ledger stays in this browser with IndexedDB — no account, no upload.",
              "Every calculation is explainable, from savings rate to duplicate detection.",
            ].map((line) => (
              <li key={line} className="flex gap-2.5">
                <Check className="mt-0.5 size-4 shrink-0 text-primary-foreground" aria-hidden />
                {line}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-center gap-2 text-xs text-primary-foreground/70">
          <ShieldCheck className="size-3.5" aria-hidden />
          Local-first setup · nothing leaves this browser
        </div>
      </aside>

      {/* Wizard */}
      <main className="flex min-w-0 flex-1 flex-col px-5 py-6 sm:px-10 sm:py-8">
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col">
          <div className="mb-8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 lg:hidden">
              <LogoMark />
              <span className="text-[16px] font-semibold tracking-tight">
                Pocket<span className="font-normal text-muted-foreground">Ledger</span>
              </span>
            </div>
            <p className="text-xs text-muted-foreground lg:ml-auto">
              Step <span className="tabular font-medium text-foreground">{step + 1}</span> of {STEPS.length} · {STEPS[step]}
            </p>
          </div>

          <ProgressBar value={((step + 1) / STEPS.length) * 100} className="mb-8 h-1.5" label={`Onboarding progress: step ${step + 1} of ${STEPS.length}`} />

          <div className="flex-1">
            {step === 0 ? (
              <section className="space-y-6">
                <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
                  <Sparkles className="size-3.5 text-primary" aria-hidden />
                  Welcome to PocketLedger
                </span>
                <h1 className="font-display text-[38px] leading-[1.05] tracking-tight sm:text-[46px]">
                  Your money deserves a <em>clearer picture.</em>
                </h1>
                <p className="max-w-lg text-[15px] leading-relaxed text-muted-foreground">
                  Let’s set up your workspace in about a minute. You’ll choose how money is formatted, optionally add an income estimate and a first budget, and
                  pick where your data comes from. Everything here stays on this device and can be changed later in Settings.
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    { icon: Wallet, title: "Private by default", text: "Stored in this browser, never uploaded." },
                    { icon: Sparkles, title: "Real calculations", text: "Integer minor units, tested edge cases." },
                    { icon: ShieldCheck, title: "Honest boundaries", text: "Demo bank connections are labelled as simulated." },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.title} className="rounded-xl border border-border bg-card p-3.5">
                        <Icon className="mb-2 size-4 text-primary" aria-hidden />
                        <p className="text-sm font-medium">{item.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{item.text}</p>
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Button size="lg" onClick={goNext}>
                    Get started
                    <ArrowRight className="size-4" aria-hidden />
                  </Button>
                  <Button size="lg" variant="ghost" disabled={submitting} onClick={() => void exploreDemoDirectly()}>
                    {submitting ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
                    Skip setup and explore the demo
                  </Button>
                </div>
                <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                  <span className="font-medium text-foreground">Portfolio demo:</span> PocketLedger is a public portfolio project. Please do not enter real bank
                  credentials, card numbers, or other sensitive banking information.
                </p>
              </section>
            ) : null}

            {step === 1 ? (
              <section className="space-y-5">
                <header className="space-y-1.5">
                  <h1 className="text-2xl font-semibold tracking-tight">How should PocketLedger look and count?</h1>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    Defaults are tuned for Bangladesh (BDT, day-first dates, South Asian grouping), but nothing is fixed — change any of it here or later.
                  </p>
                </header>

                <div className="space-y-1.5">
                  <Label htmlFor={id("name")}>What should we call you? <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <Input id={id("name")} value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="e.g. Rumi" autoComplete="off" maxLength={60} />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor={id("currency")}>Default currency</Label>
                    <Select value={baseCurrency} onValueChange={(value) => selectCurrency(value as CurrencyCode)}>
                      <SelectTrigger id={id("currency")} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CURRENCIES.map((code) => (
                          <SelectItem key={code} value={code}>
                            {code} · {CURRENCY_META[code].name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={id("locale")}>Locale</Label>
                    <Select value={locale} onValueChange={setLocale}>
                      <SelectTrigger id={id("locale")} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LOCALE_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={id("date")}>Date format</Label>
                    <Select value={dateFormat} onValueChange={(value) => setDateFormat(value as DateFormatPreference)}>
                      <SelectTrigger id={id("date")} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DATE_FORMAT_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label} · {option.example}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={id("number")}>Number grouping</Label>
                    <Select
                      value={numberFormat}
                      onValueChange={(value) => {
                        setNumberFormat(value as NumberFormatPreference);
                        setNumberFormatTouched(true);
                      }}
                    >
                      <SelectTrigger id={id("number")} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="indian">South Asian · 1,20,000</SelectItem>
                        <SelectItem value="western">Western · 120,000</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-muted-foreground">
                      Suggested for {baseCurrency}: {currencyFormat === "indian" ? "South Asian" : "Western"} grouping.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={id("week")}>First day of the week</Label>
                    <Select value={firstDayOfWeek} onValueChange={setFirstDayOfWeek}>
                      <SelectTrigger id={id("week")} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FIRST_DAY_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={String(option.value)}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-sm leading-none font-medium">Language</span>
                    <div className="flex h-8 items-center rounded-lg border border-border bg-muted/40 px-2.5 text-sm text-muted-foreground">English (interface)</div>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-medium">Theme</p>
                  <ThemeSegmented value={theme} onChange={selectTheme} idPrefix={id("theme")} />
                  <p className="text-[11px] text-muted-foreground">You can switch between light, dark, and system at any time. Timezone is set to {timezone}.</p>
                </div>
              </section>
            ) : null}

            {step === 2 ? (
              <section className="space-y-5">
                <header className="space-y-1.5">
                  <h1 className="text-2xl font-semibold tracking-tight">A rough monthly income helps put things in context</h1>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    This is optional. PocketLedger never treats it as a transaction — income totals, savings rate, and cash flow are always calculated from the
                    income entries you actually record. The estimate is only used as a reference while your ledger is young.
                  </p>
                </header>

                <div className="space-y-1.5">
                  <Label htmlFor={id("income")}>Monthly income estimate ({baseCurrency}) <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <div className="relative max-w-xs">
                    <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">{CURRENCY_META[baseCurrency].symbol}</span>
                    <Input
                      id={id("income")}
                      inputMode="decimal"
                      className="tabular pl-9"
                      value={monthlyIncome}
                      onChange={(event) => setMonthlyIncome(event.target.value)}
                      placeholder="e.g. 85000"
                      aria-invalid={Boolean(fieldErrors.income)}
                      autoComplete="off"
                    />
                  </div>
                  <FieldError message={fieldErrors.income} />
                </div>

                <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3.5">
                  <div className="space-y-1">
                    <p className="text-sm font-medium">My income varies from month to month</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Turn this on for freelance, business, or seasonal income. Reports still use actual recorded income; nothing is smoothed or assumed.
                    </p>
                  </div>
                  <Switch checked={irregularIncome} onCheckedChange={setIrregularIncome} aria-label="Income varies from month to month" />
                </div>

                <p className="text-xs leading-relaxed text-muted-foreground">
                  Not sure yet? Leave it empty and move on — you can add or change the estimate in Settings → Profile &amp; regional whenever you like.
                </p>
              </section>
            ) : null}

            {step === 3 ? (
              <section className="space-y-5">
                <header className="space-y-1.5">
                  <h1 className="text-2xl font-semibold tracking-tight">Start with a budget?</h1>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    A single monthly budget gives the dashboard something to track from day one. You can add more categories or overall limits later.
                  </p>
                </header>

                {source === "demo" ? (
                  <div className="rounded-xl border border-info/25 bg-info/[0.06] px-4 py-3.5 text-sm leading-relaxed text-muted-foreground">
                    <span className="font-medium text-foreground">The sample scenario already includes budgets.</span> Loading demo data brings its own grocery,
                    dining, transport, shopping, utilities, and overall limits calibrated to the generated activity, so there is nothing to set up here.
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3.5">
                      <div className="space-y-1">
                        <p className="text-sm font-medium">Create a monthly budget now</p>
                        <p className="text-xs leading-relaxed text-muted-foreground">Monthly budgets follow the calendar month. You can switch it off to skip this step.</p>
                      </div>
                      <Switch checked={budgetEnabled} onCheckedChange={setBudgetEnabled} aria-label="Create a monthly budget now" />
                    </div>

                    {budgetEnabled ? (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor={id("budget-category")}>What should it cover?</Label>
                          <Select value={budgetCategoryId} onValueChange={setBudgetCategoryId}>
                            <SelectTrigger id={id("budget-category")} className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="overall">Overall spending (every expense category)</SelectItem>
                              {expenseCategories.map((category) => (
                                <SelectItem key={category.id} value={category.id}>
                                  {category.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor={id("budget-amount")}>Monthly limit ({baseCurrency})</Label>
                          <div className="relative">
                            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">{CURRENCY_META[baseCurrency].symbol}</span>
                            <Input
                              id={id("budget-amount")}
                              inputMode="decimal"
                              className="tabular pl-9"
                              value={budgetAmount}
                              onChange={(event) => setBudgetAmount(event.target.value)}
                              placeholder="e.g. 20000"
                              aria-invalid={Boolean(fieldErrors.budget)}
                              autoComplete="off"
                            />
                          </div>
                          <FieldError message={fieldErrors.budget} />
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No problem — you can create budgets any time from the Budgets page.</p>
                    )}
                  </>
                )}
              </section>
            ) : null}

            {step === 4 ? (
              <section className="space-y-5">
                <header className="space-y-1.5">
                  <h1 className="text-2xl font-semibold tracking-tight">Where should your first data come from?</h1>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    Nothing here leaves your device. You can switch later — starting an empty workspace or loading demo data never requires redoing setup.
                  </p>
                </header>

                <div role="radiogroup" aria-label="Initial data source" className="space-y-2.5">
                  {(
                    [
                      { value: "demo" as const, icon: Sparkles, title: "Load sample data", text: "Explore a complete, realistic workspace with several months of activity. All records are clearly labelled demo data." },
                      { value: "csv" as const, icon: Upload, title: "Import a bank CSV", text: "Start with your own statement. We create an empty workspace, then open the import wizard where you map columns and review duplicates." },
                      { value: "empty" as const, icon: FilePlus2, title: "Start with an empty workspace", text: "Default categories and starter rules are ready; you add your first account and transactions yourself." },
                    ] as const
                  ).map((option) => {
                    const selected = source === option.value;
                    const Icon = option.icon;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setSource(option.value)}
                        className={cn(
                          "flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          selected ? "border-primary bg-primary/[0.045] ring-1 ring-primary" : "border-border bg-card hover:bg-muted/40",
                        )}
                      >
                        <span className={cn("mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg", selected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                          <Icon className="size-4" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium">{option.title}</span>
                          <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{option.text}</span>
                        </span>
                        <span className={cn("mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border", selected ? "border-primary bg-primary text-primary-foreground" : "border-border")} aria-hidden>
                          {selected ? <Check className="size-3" /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {source === "demo" ? (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Choose a scenario</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {DEMO_SCENARIOS.map((scenario) => {
                        const selected = scenarioId === scenario.id;
                        return (
                          <button
                            key={scenario.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setScenarioId(scenario.id)}
                            className={cn(
                              "flex flex-col gap-1.5 rounded-xl border p-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              selected ? "border-primary bg-primary/[0.045]" : "border-border bg-card hover:bg-muted/40",
                            )}
                          >
                            <span className="flex items-center gap-2 text-sm font-medium">
                              <IconGlyph icon={scenario.icon} className="size-4 text-primary" />
                              {scenario.name}
                            </span>
                            <span className="text-xs leading-relaxed text-muted-foreground">{scenario.description}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      Demo scenarios replace workspace data when loaded. Accounts, transactions, budgets, schedules, and goals are fictional sample records; the USD
                      example uses a manual sample rate (1 USD = 122.5 BDT), not a live rate.
                    </p>
                  </div>
                ) : null}
              </section>
            ) : null}

            {step === 5 ? (
              <section className="space-y-5">
                <header className="space-y-1.5">
                  <div className="flex size-11 items-center justify-center rounded-full bg-success/10 text-success">
                    <Check className="size-5" aria-hidden />
                  </div>
                  <h1 className="text-2xl font-semibold tracking-tight">Everything is ready{displayName.trim() ? `, ${displayName.trim().split(/\s+/)[0]}` : ""}.</h1>
                  <p className="text-sm leading-relaxed text-muted-foreground">Here is a quick summary of your choices. You can change any of them later in Settings.</p>
                </header>

                <dl className="divide-y divide-border/70 rounded-xl border border-border bg-card">
                  {[
                    { label: "Name", value: displayName.trim() || "Not set" },
                    { label: "Base currency & locale", value: `${baseCurrency} · ${locale}` },
                    { label: "Date & number format", value: `${DATE_FORMAT_OPTIONS.find((option) => option.value === dateFormat)?.example ?? dateFormat} · ${numberFormat === "indian" ? "1,20,000" : "120,000"}` },
                    { label: "Week starts on", value: FIRST_DAY_OPTIONS.find((option) => String(option.value) === firstDayOfWeek)?.label ?? "Sunday" },
                    { label: "Monthly income estimate", value: monthlyIncome.trim() ? `${CURRENCY_META[baseCurrency].symbol}${monthlyIncome.trim()}${irregularIncome ? " (varies)" : ""}` : "Not set" },
                    {
                      label: "First budget",
                      value: source === "demo" ? "Included with the demo scenario" : budgetEnabled && budgetAmount.trim() ? `${expenseCategories.find((category) => category.id === budgetCategoryId)?.name ?? (budgetCategoryId === "overall" ? "Overall spending" : "Monthly budget")} · ${budgetAmount.trim()} ${baseCurrency}/month` : "Skipped",
                    },
                    {
                      label: "Data source",
                      value: source === "demo" ? `Sample data — ${selectedScenario?.name ?? scenarioId}` : source === "csv" ? "Empty workspace, then CSV import wizard" : "Empty workspace",
                    },
                  ].map((row) => (
                    <div key={row.label} className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                      <dt className="text-xs text-muted-foreground">{row.label}</dt>
                      <dd className="text-sm font-medium sm:text-right">{row.value}</dd>
                    </div>
                  ))}
                </dl>

                <div className="rounded-xl bg-muted/40 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                  <span className="font-medium text-foreground">Before you begin:</span> PocketLedger stores everything in this browser with IndexedDB. It is not
                  encrypted at rest, so use it on a device you trust and export a JSON backup from Settings → Data when it matters. This is a public portfolio
                  demo: do not enter real bank credentials, card numbers, or other sensitive banking information.
                </div>

                {error ? (
                  <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {error}
                  </p>
                ) : null}
              </section>
            ) : null}
          </div>

          {/* Footer navigation */}
          {step === 0 ? (
            <p className="mt-8 text-[11px] text-muted-foreground">Takes about a minute · all fields can be edited later · today is {todayIso()}</p>
          ) : (
            <div className="mt-8 flex flex-col-reverse gap-2 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
              <Button type="button" variant="ghost" onClick={goBack} disabled={submitting}>
                <ArrowLeft className="size-4" aria-hidden />
                Back
              </Button>

              {step < STEPS.length - 1 ? (
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                  {step === 2 || step === 3 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        if (step === 2) setMonthlyIncome("");
                        if (step === 3) setBudgetEnabled(false);
                        goNext();
                      }}
                    >
                      Skip this step
                    </Button>
                  ) : null}
                  <Button type="button" size="lg" onClick={goNext}>
                    Continue
                    <ArrowRight className="size-4" aria-hidden />
                  </Button>
                </div>
              ) : (
                <Button type="button" size="lg" onClick={() => void finish()} disabled={submitting}>
                  {submitting ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
                  Enter PocketLedger
                </Button>
              )}
            </div>
          )}

          {error && step !== 5 ? (
            <p role="alert" className="mt-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      </main>
    </div>
  );
}
