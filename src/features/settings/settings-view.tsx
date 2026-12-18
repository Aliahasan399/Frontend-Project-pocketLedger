"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Bell,
  Check,
  Database,
  Globe2,
  Info,
  LoaderCircle,
  Palette,
  Plus,
  ShieldCheck,
  Sparkles,
  Tags,
  Trash2,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/hooks/use-app-data";
import { useFormatters } from "@/hooks/use-format";
import { siteConfig } from "@/constants/site";
import { CURRENCIES, type CurrencyCode, type ThemePreference } from "@/types/domain";
import { CURRENCY_META, DATE_FORMAT_OPTIONS, FIRST_DAY_OPTIONS, LOCALE_OPTIONS } from "@/constants/currencies";
import { parseAmountInput } from "@/lib/formatting/money";
import { todayIso } from "@/lib/formatting/date";
import { applyReducedMotion, applyTheme } from "@/lib/theme";
import { errorMessage } from "@/lib/errors";
import { updatePreferences } from "@/lib/repositories/preferences";
import { deleteExchangeRate, upsertExchangeRate } from "@/lib/repositories/extras";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog, FieldError, PageHeader, StatusPill } from "@/components/shared/atoms";
import { ThemeSegmented } from "@/components/shared/theme-controls";
import { CategoriesPanel, RulesPanel } from "@/features/settings/categories-settings";
import { DataPanel } from "@/features/settings/data-settings";

type SettingsTab = "profile" | "appearance" | "notifications" | "categories" | "rules" | "data" | "privacy";
type FirstDayOption = 0 | 1 | 6;

const TABS: { value: SettingsTab; label: string; icon: typeof UserRound }[] = [
  { value: "profile", label: "Profile & regional", icon: Globe2 },
  { value: "appearance", label: "Appearance", icon: Palette },
  { value: "notifications", label: "Notifications", icon: Bell },
  { value: "categories", label: "Categories", icon: Tags },
  { value: "rules", label: "Rules", icon: Sparkles },
  { value: "data", label: "Data", icon: Database },
  { value: "privacy", label: "Privacy", icon: ShieldCheck },
];

const VALID_TABS = new Set<string>(TABS.map((tab) => tab.value));

function parseTab(value: string | null): SettingsTab {
  return value && VALID_TABS.has(value) ? (value as SettingsTab) : "profile";
}

function minorToInput(minor: number | null): string {
  if (!minor) return "";
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
}

export function SettingsView() {
  const searchParams = useSearchParams();
  const key = searchParams.toString();
  return <SettingsViewInner key={key} initialTab={parseTab(searchParams.get("tab"))} initialQuery={searchParams.get("q") ?? ""} />;
}

function SettingsViewInner({ initialTab, initialQuery }: { initialTab: SettingsTab; initialQuery: string }) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        description="Preferences, appearance, notifications, categories, categorization rules, backups, and a plain-language privacy summary — all stored in this browser."
      />

      <Tabs value={tab} onValueChange={(value) => setTab(value as SettingsTab)} className="gap-5">
        <TabsList className="h-auto w-full flex-wrap justify-start gap-1 bg-muted p-1 sm:w-auto">
          {TABS.map((item) => {
            const Icon = item.icon;
            return (
              <TabsTrigger key={item.value} value={item.value} className="h-8 gap-1.5 px-2.5 text-xs sm:px-3 sm:text-sm">
                <Icon className="size-3.5 sm:size-4" aria-hidden />
                {item.label}
              </TabsTrigger>
            );
          })}
        </TabsList>

        <TabsContent value="profile">
          <ProfilePanel />
        </TabsContent>
        <TabsContent value="appearance">
          <AppearancePanel />
        </TabsContent>
        <TabsContent value="notifications">
          <NotificationsPanel />
        </TabsContent>
        <TabsContent value="categories">
          <CategoriesPanel initialQuery={initialQuery} />
        </TabsContent>
        <TabsContent value="rules">
          <RulesPanel />
        </TabsContent>
        <TabsContent value="data">
          <DataPanel />
        </TabsContent>
        <TabsContent value="privacy">
          <PrivacyPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Profile, regional, and exchange rates                               */
/* ------------------------------------------------------------------ */

function ProfilePanel() {
  const data = useAppData();
  const formatters = useFormatters();
  const idPrefix = useId();

  const prefs = data?.preferences;
  const [displayName, setDisplayName] = useState(prefs?.displayName ?? "");
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(prefs?.baseCurrency ?? "BDT");
  const [locale, setLocale] = useState(prefs?.locale ?? "en-BD");
  const [dateFormat, setDateFormat] = useState(prefs?.dateFormat ?? "dd/MM/yyyy");
  const [numberFormat, setNumberFormat] = useState(prefs?.numberFormat ?? "indian");
  const [firstDayOfWeek, setFirstDayOfWeek] = useState<string>(String(prefs?.firstDayOfWeek ?? 0));
  const [timezone, setTimezone] = useState(prefs?.timezone ?? "Asia/Dhaka");
  const [monthlyIncome, setMonthlyIncome] = useState(minorToInput(prefs?.monthlyIncomeEstimateMinor ?? null));
  const [irregularIncome, setIrregularIncome] = useState(prefs?.irregularIncome ?? false);
  const [threshold, setThreshold] = useState(String(prefs?.budgetWarningThreshold ?? 80));
  const [errors, setErrors] = useState<{ income?: string; threshold?: string; timezone?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  const localeOptions = useMemo(() => {
    const list = [...LOCALE_OPTIONS];
    if (!list.some((option) => option.value === locale)) list.unshift({ value: locale, label: locale });
    return list;
  }, [locale]);

  if (!data || !prefs) return null;

  const save = async () => {
    setErrors({});
    const next: typeof errors = {};
    let incomeMinor: number | null = null;
    if (monthlyIncome.trim()) {
      const parsed = parseAmountInput(monthlyIncome);
      if (parsed === null || parsed < 0) next.income = "Enter a valid positive amount or leave it empty";
      else incomeMinor = parsed;
    }
    const thresholdNumber = Number(threshold);
    if (!Number.isFinite(thresholdNumber) || thresholdNumber < 0 || thresholdNumber > 200) next.threshold = "Use a number between 0 and 200";
    if (!timezone.trim()) next.timezone = "Enter a timezone such as Asia/Dhaka";
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }
    setSaving(true);
    try {
      const updated = await updatePreferences({
        displayName: displayName.trim(),
        baseCurrency,
        locale,
        dateFormat: dateFormat as typeof prefs.dateFormat,
        numberFormat: numberFormat as typeof prefs.numberFormat,
        firstDayOfWeek: Number(firstDayOfWeek) as FirstDayOption,
        timezone: timezone.trim(),
        monthlyIncomeEstimateMinor: incomeMinor,
        irregularIncome,
        budgetWarningThreshold: thresholdNumber,
      });
      setDisplayName(updated.displayName);
      setTimezone(updated.timezone);
      toast.success("Preferences saved", { description: "Formatting, calendars, and conversions now use these settings." });
    } catch (error) {
      setErrors({ form: errorMessage(error) });
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="gap-4">
        <CardHeader className="gap-1">
          <CardTitle>Profile &amp; regional settings</CardTitle>
          <CardDescription>How PocketLedger addresses you and formats money, dates, and weeks. You can change everything later.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-5"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-name`}>Display name</Label>
                <Input id={`${idPrefix}-name`} value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Used in the dashboard greeting" autoComplete="off" maxLength={60} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-tz`}>Timezone</Label>
                <Input id={`${idPrefix}-tz`} value={timezone} onChange={(event) => setTimezone(event.target.value)} placeholder="Asia/Dhaka" autoComplete="off" aria-invalid={Boolean(errors.timezone)} />
                <FieldError message={errors.timezone} />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-currency`}>Base currency</Label>
                <Select value={baseCurrency} onValueChange={(value) => { setBaseCurrency(value as CurrencyCode); }}>
                  <SelectTrigger id={`${idPrefix}-currency`} className="w-full">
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
                <Label htmlFor={`${idPrefix}-locale`}>Locale</Label>
                <Select value={locale} onValueChange={setLocale}>
                  <SelectTrigger id={`${idPrefix}-locale`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {localeOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-date`}>Date format</Label>
                <Select value={dateFormat} onValueChange={(value) => setDateFormat(value as typeof prefs.dateFormat)}>
                  <SelectTrigger id={`${idPrefix}-date`} className="w-full">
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
                <Label htmlFor={`${idPrefix}-number`}>Number grouping</Label>
                <Select value={numberFormat} onValueChange={(value) => setNumberFormat(value as typeof prefs.numberFormat)}>
                  <SelectTrigger id={`${idPrefix}-number`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="indian">South Asian · 1,20,000</SelectItem>
                    <SelectItem value="western">Western · 120,000</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-week`}>First day of the week</Label>
                <Select value={firstDayOfWeek} onValueChange={setFirstDayOfWeek}>
                  <SelectTrigger id={`${idPrefix}-week`} className="w-full">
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
                <Label htmlFor={`${idPrefix}-threshold`}>Budget warning threshold (%)</Label>
                <Input id={`${idPrefix}-threshold`} type="number" min={0} max={200} value={threshold} onChange={(event) => setThreshold(event.target.value)} aria-invalid={Boolean(errors.threshold)} />
                <FieldError message={errors.threshold} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor={`${idPrefix}-income`}>
                  Monthly income estimate ({baseCurrency}) <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="relative w-full sm:max-w-[220px]">
                    <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">{formatters.symbol(baseCurrency)}</span>
                    <Input
                      id={`${idPrefix}-income`}
                      inputMode="decimal"
                      className="tabular pl-9"
                      value={monthlyIncome}
                      onChange={(event) => setMonthlyIncome(event.target.value)}
                      placeholder="e.g. 85000"
                      aria-invalid={Boolean(errors.income)}
                      autoComplete="off"
                    />
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <Switch checked={irregularIncome} onCheckedChange={setIrregularIncome} aria-label="Income varies from month to month" />
                    My income varies month to month
                  </label>
                </div>
                <FieldError message={errors.income} />
              </div>
            </div>

            <div className="rounded-lg bg-muted/50 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">Preview: </span>
              {formatters.formatMoney(120000_00, baseCurrency)} · {formatters.formatDate("2026-03-05")} · week starts{" "}
              {FIRST_DAY_OPTIONS.find((option) => String(option.value) === firstDayOfWeek)?.label ?? "Sunday"}. Changing the base currency only changes how
              converted totals are displayed — it never rewrites stored amounts or invents exchange rates.
            </div>

            {errors.form ? (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {errors.form}
              </p>
            ) : null}

            <div className="flex justify-end">
              <Button type="submit" disabled={saving}>
                {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
                Save preferences
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <ExchangeRatesPanel baseCurrency={prefs.baseCurrency} />
    </div>
  );
}

function ExchangeRatesPanel({ baseCurrency }: { baseCurrency: CurrencyCode }) {
  const data = useAppData();
  const idPrefix = useId();
  const [from, setFrom] = useState<CurrencyCode>(baseCurrency === "USD" ? "EUR" : "USD");
  const [to, setTo] = useState<CurrencyCode>(baseCurrency);
  const [rate, setRate] = useState("");
  const [effectiveDate, setEffectiveDate] = useState(todayIso());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  if (!data) return null;

  const save = async () => {
    setError(null);
    const value = Number(rate.replace(/,/g, ""));
    if (!Number.isFinite(value) || value <= 0) {
      setError("Enter a rate greater than zero");
      return;
    }
    if (from === to) {
      setError("Choose two different currencies");
      return;
    }
    setSaving(true);
    try {
      await upsertExchangeRate({ baseCurrency: from, targetCurrency: to, rate: value, effectiveDate });
      toast.success("Exchange rate saved", { description: `1 ${from} = ${value} ${to}. Used only for converted totals in this browser.` });
      setRate("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const targetRate = deleteTarget ? data.exchangeRates.find((item) => item.id === deleteTarget) : null;

  return (
    <Card className="gap-4">
      <CardHeader className="gap-1">
        <CardTitle>Manual exchange rates</CardTitle>
        <CardDescription>
          PocketLedger never adds different currencies together without a rate you provide. Rates here are stored locally, labelled manual, and never fetched
          from a live service.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {data.exchangeRates.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-3 text-xs leading-relaxed text-muted-foreground">
            No manual rates configured yet. Balances, budgets, and reports keep each foreign currency separate until you add one.
          </p>
        ) : (
          <ul className="divide-y divide-border/70 rounded-xl border border-border">
            {data.exchangeRates.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="tabular font-medium">
                    1 {item.baseCurrency} = {item.rate} {item.targetCurrency}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Effective {item.effectiveDate} · source: manual · inverse 1 {item.targetCurrency} = {(1 / item.rate).toPrecision(4)} {item.baseCurrency}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={`Delete rate ${item.baseCurrency} to ${item.targetCurrency}`}
                  onClick={() => setDeleteTarget(item.id)}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}

        <form
          className="grid gap-3 rounded-xl border border-border p-3.5 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-from`} className="text-xs">From</Label>
            <Select value={from} onValueChange={(value) => setFrom(value as CurrencyCode)}>
              <SelectTrigger id={`${idPrefix}-from`} className="w-full" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CURRENCIES.map((code) => (
                  <SelectItem key={code} value={code}>
                    {code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-to`} className="text-xs">To</Label>
            <Select value={to} onValueChange={(value) => setTo(value as CurrencyCode)}>
              <SelectTrigger id={`${idPrefix}-to`} className="w-full" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CURRENCIES.map((code) => (
                  <SelectItem key={code} value={code}>
                    {code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-rate`} className="text-xs">Rate · 1 {from} equals</Label>
            <Input
              id={`${idPrefix}-rate`}
              inputMode="decimal"
              className="tabular"
              value={rate}
              onChange={(event) => setRate(event.target.value)}
              placeholder={`e.g. 122.5 ${to}`}
              aria-invalid={Boolean(error)}
              autoComplete="off"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-date`} className="text-xs">Effective date</Label>
            <Input id={`${idPrefix}-date`} type="date" value={effectiveDate} onChange={(event) => setEffectiveDate(event.target.value)} />
          </div>
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Plus className="size-3.5" aria-hidden />}
            Save rate
          </Button>
        </form>
        {error ? <FieldError message={error} /> : null}

        <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Example: to include a USD account in your {baseCurrency} totals, add “1 USD equals 122.5 {baseCurrency}”. One rate is kept per currency pair; saving the
          inverse pair replaces the opposite one so the table never holds conflicting values.
        </p>
      </CardContent>

      <ConfirmDialog
        open={targetRate !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete this exchange rate?"
        description={
          targetRate
            ? `Amounts in ${targetRate.baseCurrency} will no longer be converted to ${targetRate.targetCurrency} in totals. They will be shown separately instead.`
            : ""
        }
        confirmLabel="Delete rate"
        destructive
        onConfirm={async () => {
          if (!targetRate) return;
          try {
            await deleteExchangeRate(targetRate.id);
            toast.success("Exchange rate deleted");
          } catch (err) {
            toast.error(errorMessage(err));
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Appearance                                                          */
/* ------------------------------------------------------------------ */

function AppearancePanel() {
  const data = useAppData();
  if (!data) return null;
  const prefs = data.preferences;

  const setTheme = async (theme: ThemePreference) => {
    try {
      applyTheme(theme);
      await updatePreferences({ theme });
      toast.success(`Theme set to ${theme}`, { description: "Both light and dark themes use the same design tokens and are tuned for contrast." });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const setMotion = async (reduce: boolean) => {
    const next = reduce ? "reduce" : "system";
    try {
      applyReducedMotion(next);
      await updatePreferences({ reducedMotion: next });
      toast.success(reduce ? "Reduced motion enabled" : "Following your system motion setting");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="gap-4">
        <CardHeader className="gap-1">
          <CardTitle>Theme</CardTitle>
          <CardDescription>Light uses warm ledger-paper neutrals with evergreen ink; dark uses deep pine charcoal with a mint primary. System follows your OS.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ThemeSegmented value={prefs.theme} onChange={(theme) => void setTheme(theme)} idPrefix="settings-theme" />
          <div className="grid grid-cols-3 gap-2" aria-hidden>
            <div className="rounded-xl border border-border bg-[oklch(0.985_0.004_95)] p-3 text-[oklch(0.21_0.015_160)]">
              <div className="mb-2 h-2 w-10 rounded-full bg-[oklch(0.36_0.07_162)]" />
              <div className="h-1.5 w-full rounded-full bg-[oklch(0.9_0.007_95)]" />
              <div className="mt-1.5 h-1.5 w-2/3 rounded-full bg-[oklch(0.9_0.007_95)]" />
              <p className="mt-2 text-[10px] font-medium">Ledger paper</p>
            </div>
            <div className="rounded-xl border border-border bg-[oklch(0.205_0.014_165)] p-3 text-[oklch(0.95_0.008_95)]">
              <div className="mb-2 h-2 w-10 rounded-full bg-[oklch(0.8_0.11_156)]" />
              <div className="h-1.5 w-full rounded-full bg-[oklch(1_0_0_/_0.12)]" />
              <div className="mt-1.5 h-1.5 w-2/3 rounded-full bg-[oklch(1_0_0_/_0.12)]" />
              <p className="mt-2 text-[10px] font-medium">Pine charcoal</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="mb-2 flex gap-1">
                <span className="size-3 rounded-full" style={{ backgroundColor: "var(--chart-1)" }} />
                <span className="size-3 rounded-full" style={{ backgroundColor: "var(--chart-2)" }} />
                <span className="size-3 rounded-full" style={{ backgroundColor: "var(--chart-4)" }} />
                <span className="size-3 rounded-full" style={{ backgroundColor: "var(--chart-3)" }} />
              </div>
              <div className="h-1.5 w-full rounded-full bg-muted" />
              <div className="mt-1.5 h-1.5 w-2/3 rounded-full bg-muted" />
              <p className="mt-2 text-[10px] font-medium text-muted-foreground">Chart tokens</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="gap-4">
        <CardHeader className="gap-1">
          <CardTitle>Motion</CardTitle>
          <CardDescription>Animations in PocketLedger are short and functional: dialog fades, sidebar width, progress bars, and chart entrances.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start justify-between gap-4 rounded-xl border border-border px-3.5 py-3">
            <div className="space-y-1">
              <p className="text-sm font-medium">Reduce motion</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                When on, transitions and animations are cut to near-zero. Your operating system’s reduced-motion setting is always respected as well, whatever
                this switch says.
              </p>
            </div>
            <Switch
              checked={prefs.reducedMotion === "reduce"}
              onCheckedChange={(checked) => void setMotion(checked)}
              aria-label="Reduce motion"
            />
          </div>
          <div className="rounded-lg bg-muted/50 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
            Status: <span className="font-medium text-foreground">{prefs.reducedMotion === "reduce" ? "Reduced motion is on" : "Following system preference"}</span>
            {typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? " · your system currently requests reduced motion." : " · your system does not request reduced motion."}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Notifications                                                       */
/* ------------------------------------------------------------------ */

const NOTIFICATION_ROWS: { key: "budgetWarnings" | "upcomingBills" | "subscriptionReminders" | "savingsReminders"; title: string; description: string }[] = [
  { key: "budgetWarnings", title: "Budget warnings & exceeded limits", description: "Alert when a budget crosses its warning threshold or goes over its limit." },
  { key: "upcomingBills", title: "Upcoming bills & expected income", description: "Alert when a recurring payment or income schedule enters its reminder window." },
  { key: "subscriptionReminders", title: "Subscription renewals", description: "Alert before subscriptions and similar plans renew." },
  { key: "savingsReminders", title: "Savings goal deadlines", description: "Alert when a savings goal’s target date is within 30 days and still short of its target." },
];

function NotificationsPanel() {
  const data = useAppData();
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() =>
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported",
  );
  const [busy, setBusy] = useState(false);

  if (!data) return null;
  const prefs = data.preferences;
  const browserOn = prefs.notifications.browserNotifications;

  const toggle = async (key: (typeof NOTIFICATION_ROWS)[number]["key"], checked: boolean) => {
    try {
      await updatePreferences({ notifications: { [key]: checked } });
      toast.success("Notification preference saved", { description: checked ? "You will be alerted in the notification center." : "You will no longer be alerted for this." });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const showBrowserNotification = (title: string, body: string) => {
    try {
      new Notification(title, { body });
    } catch {
      toast.info("Your browser accepted permission but could not show a notification right now.");
    }
  };

  const requestBrowser = async () => {
    if (permission === "unsupported") return;
    setBusy(true);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === "granted") {
        await updatePreferences({ notifications: { browserNotifications: true } });
        showBrowserNotification("PocketLedger notifications are on", "This is a one-off test notification from your browser. In-app alerts always stay available in the bell.");
        toast.success("Browser notifications enabled", { description: "Sent one test notification. PocketLedger only sends alerts when you press “Scan for alerts” or open the app." });
      } else {
        toast.error("Browser notifications were not allowed", { description: "You can change this in your browser’s site settings at any time. In-app notifications still work." });
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const turnOffBrowser = async () => {
    try {
      await updatePreferences({ notifications: { browserNotifications: false } });
      toast.success("Browser notifications turned off", { description: "In-app notifications stay on. Nothing is sent to your browser." });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const sendTest = () => showBrowserNotification("PocketLedger test notification", "Browser notifications are enabled on this device.");

  return (
    <div className="space-y-4">
      <Card className="gap-4">
        <CardHeader className="gap-1">
          <CardTitle>In-app notifications</CardTitle>
          <CardDescription>
            Alerts appear in the notification center (the bell in the header). PocketLedger never sends email, SMS, or push messages, and these preferences only
            control what the local alert generator creates.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {NOTIFICATION_ROWS.map((row) => (
            <div key={row.key} className="flex items-start justify-between gap-4 rounded-xl border border-border px-3.5 py-3">
              <div className="space-y-0.5">
                <p className="text-sm font-medium">{row.title}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">{row.description}</p>
              </div>
              <Switch checked={prefs.notifications[row.key]} onCheckedChange={(checked) => void toggle(row.key, checked)} aria-label={row.title} />
            </div>
          ))}
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Alerts are generated locally from your budgets, schedules, and goals when you open PocketLedger and de-duplicated per period or due date, so the same
            alert is never repeated. You can also run “Scan for alerts” from the notification center at any time.
          </p>
        </CardContent>
      </Card>

      <Card className="gap-4">
        <CardHeader className="gap-1">
          <CardTitle>Browser notifications</CardTitle>
          <CardDescription>
            Optional and off by default. PocketLedger only calls the browser’s permission API after you press the button below — never on page load and never
            repeatedly.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={permission === "granted" && browserOn ? "success" : permission === "denied" ? "danger" : "neutral"}>
              {permission === "unsupported"
                ? "Not supported in this browser"
                : permission === "denied"
                  ? "Blocked by browser settings"
                  : permission === "granted" && browserOn
                    ? "Browser notifications on"
                    : permission === "granted"
                      ? "Permission granted · alerts off"
                      : "Permission not requested"}
            </StatusPill>
            <span className="text-[11px] text-muted-foreground">No service worker or push server is involved.</span>
          </div>

          {permission === "unsupported" ? (
            <p className="rounded-lg bg-muted/50 px-3 py-2.5 text-xs text-muted-foreground">This browser does not expose the Notification API. In-app alerts in the bell keep working normally.</p>
          ) : permission === "denied" ? (
            <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2.5 text-xs leading-relaxed text-destructive">
              Your browser is blocking notifications for this site. Allow notifications in the browser’s site settings, then reload this page to enable them.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {permission !== "granted" ? (
                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void requestBrowser()}>
                  {busy ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Bell className="size-3.5" aria-hidden />}
                  Enable browser notifications
                </Button>
              ) : !browserOn ? (
                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void requestBrowser()}>
                  <Bell className="size-3.5" aria-hidden />
                  Turn on browser notifications
                </Button>
              ) : (
                <>
                  <Button type="button" variant="outline" size="sm" onClick={sendTest}>
                    <Bell className="size-3.5" aria-hidden />
                    Send test notification
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => void turnOffBrowser()}>
                    Turn off
                  </Button>
                </>
              )}
            </div>
          )}
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Even with browser notifications on, PocketLedger does not run in the background: notifications are only sent while a PocketLedger tab is open and the
            alert generator runs. If permission is denied, in-app notifications remain unaffected.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Privacy                                                             */
/* ------------------------------------------------------------------ */

function PrivacyPanel() {
  const docsBase = `${siteConfig.links.github}/blob/main/docs`;
  const blocks = [
    {
      title: "Where your data lives",
      points: [
        "Accounts, transactions, budgets, recurring payments, goals, contributions, rules, notifications, exchange rates, and reminders are stored in this browser’s IndexedDB database named “pocketledger”.",
        "Theme, reduced-motion, sidebar, and reporting-period preferences are kept in localStorage under keys beginning with “pocketledger:”.",
        "The browser does not encrypt IndexedDB or localStorage for you. Anyone who can use this browser profile (or this device) can read the data. Treat it like a paper ledger left in a drawer — convenient at home, not somewhere for secrets.",
        "Clearing this site’s data, using a different browser, or private windows removes or isolates the ledger. Nothing is synced to a cloud account. Export a JSON backup before clearing browser data.",
      ],
    },
    {
      title: "What leaves your browser",
      points: [
        "Nothing. PocketLedger has no backend, no analytics, no advertising, no error-reporting SDK, and makes no runtime API calls.",
        "PocketLedger is hosted as a static site on GitHub Pages. GitHub serves the site files and may keep standard access logs under its own privacy statement; the app never sends your ledger data.",
        "CSV files you import and files you export are read or generated entirely on this device. They are never uploaded.",
        "Fonts are bundled by Next.js at build time; the app does not call third-party font or chart services.",
      ],
    },
    {
      title: "What is simulated",
      points: [
        "“Connect demo bank” adds sample accounts and transactions from clearly labelled demo institutions. No bank is contacted and no credentials are requested.",
        "Demo scenarios (student, salaried employee, freelancer, household) generate fictional data relative to today and tag every record as demo.",
        "Exchange rates are manual values you type in. They are not live rates and are never presented as such.",
      ],
    },
    {
      title: "What a real bank integration would need",
      points: [
        "Real Plaid integration cannot be done safely from browser code. Plaid Link requires server routes to create Link tokens, exchange public tokens, store access tokens, and fetch or sync transactions — secrets must never ship in client bundles.",
        "PocketLedger keeps that provider disabled and documents the boundary instead of faking a connection or showing a fake success message.",
        "See “Security & privacy” in the technical documentation for the full boundary and recommended server architecture.",
      ],
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-xl border border-info/25 bg-info/[0.06] px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
        <p>
          <span className="font-medium text-foreground">Plain-language privacy summary.</span> PocketLedger is a local-first portfolio application. It is
          honest about what browser storage is and is not: convenient and private by default against remote servers, but not encrypted at rest on this device
          and not a replacement for a bank. This public portfolio demo asks that you do not enter real bank credentials, card numbers, or sensitive banking
          information.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {blocks.map((block) => (
          <Card key={block.title} className="gap-3">
            <CardHeader>
              <CardTitle className="text-base">{block.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="list-disc space-y-2 pl-4 text-xs leading-relaxed text-muted-foreground marker:text-muted-foreground/60">
                {block.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>

      <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        Read more:
        <Link href="/docs" className="font-medium text-primary hover:underline">Documentation hub</Link>
        <span aria-hidden>·</span>
        <a href={`${docsBase}/SECURITY_AND_PRIVACY.md`} target="_blank" rel="noreferrer" className={cn("font-medium text-primary hover:underline")}>
          Security &amp; privacy (GitHub)
        </a>
      </p>
    </div>
  );
}
