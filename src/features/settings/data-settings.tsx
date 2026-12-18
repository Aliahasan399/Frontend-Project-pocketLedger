"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DatabaseBackup,
  Download,
  FileJson,
  FileSpreadsheet,
  FolderOpen,
  LoaderCircle,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/hooks/use-app-data";
import { loadDemoScenario, loadEmptyWorkspace } from "@/lib/seed/load";
import { DEMO_SCENARIOS, type DemoScenarioId } from "@/lib/seed/scenarios";
import { buildMonthlySummary, monthlySummaryToCsv, transactionsToCsv } from "@/lib/csv/export";
import { buildBackup, clearDemoData, parseBackupText, resetAllData, restoreBackup } from "@/lib/repositories/backup";
import { errorMessage } from "@/lib/errors";
import { useFormatters } from "@/hooks/use-format";
import { resolveIcon } from "@/lib/icons";
import { downloadTextFile } from "@/lib/utils";
import { todayIso } from "@/lib/formatting/date";
import { createConversionContext } from "@/lib/calculations/currency";
import type { BackupFile } from "@/lib/db/schemas";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog, StatusPill } from "@/components/shared/atoms";

type PendingAction =
  | { kind: "scenario"; scenarioId: DemoScenarioId; name: string }
  | { kind: "clear-demo" }
  | { kind: "reset" }
  | { kind: "restore"; fileName: string; backup: BackupFile }
  | { kind: "empty" }
  | null;

export function DataPanel() {
  const data = useAppData();
  const formatters = useFormatters();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<PendingAction>(null);
  const [busy, setBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState<null | "export-json" | "export-csv" | "export-monthly">(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  if (!data) return null;

  const base = data.preferences.baseCurrency;

  const exportJson = async () => {
    setBackupBusy("export-json");
    try {
      const backup = await buildBackup();
      downloadTextFile(`pocketledger-backup-${todayIso()}.json`, JSON.stringify(backup, null, 2), "application/json");
      toast.success("JSON backup downloaded", { description: `${backup.data.transactions.length} transactions and every other table are included.` });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBackupBusy(null);
    }
  };

  const exportAllCsv = () => {
    setBackupBusy("export-csv");
    try {
      const csv = transactionsToCsv(data.transactions, {
        categoriesById: new Map(data.categories.map((category) => [category.id, category])),
        accountsById: new Map(data.accounts.map((account) => [account.id, account])),
      });
      downloadTextFile(`pocketledger-transactions-${todayIso()}.csv`, csv, "text/csv");
      toast.success("Transactions exported as CSV", { description: `${data.transactions.length} rows · signed amounts for easy re-import.` });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBackupBusy(null);
    }
  };

  const exportMonthlyCsv = () => {
    setBackupBusy("export-monthly");
    try {
      const context = createConversionContext(data.exchangeRates, base);
      const rows = buildMonthlySummary(data.transactions, { start: "1970-01-01", end: todayIso() }, context);
      if (rows.length === 0) {
        toast.info("No transactions to summarise yet");
        return;
      }
      downloadTextFile(`pocketledger-monthly-summary-${todayIso()}.csv`, monthlySummaryToCsv(rows, base), "text/csv");
      toast.success("Monthly summary exported", { description: `${rows.length} months in ${base}.` });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBackupBusy(null);
    }
  };

  const onBackupFile = async (file: File | undefined) => {
    if (!file) return;
    setRestoreError(null);
    try {
      const text = await file.text();
      const backup = parseBackupText(text);
      setPending({ kind: "restore", fileName: file.name, backup });
    } catch (error) {
      const message = errorMessage(error);
      setRestoreError(message);
      toast.error("Backup not accepted", { description: message });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const runPending = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      switch (pending.kind) {
        case "scenario": {
          await loadDemoScenario(pending.scenarioId);
          toast.success(`“${pending.name}” demo loaded`, { description: "Accounts, transactions, budgets, bills, and goals were replaced with the sample scenario. Preferences were kept." });
          break;
        }
        case "empty": {
          await loadEmptyWorkspace();
          toast.success("Empty workspace ready", { description: "Default categories and starter rules are in place. Add your first account to begin." });
          break;
        }
        case "clear-demo": {
          const removed = await clearDemoData();
          toast.success("Demo data cleared", { description: `Removed ${removed.transactions} demo transactions and ${removed.accounts} demo accounts. Your own records and default categories were kept.` });
          break;
        }
        case "reset": {
          await resetAllData();
          toast.success("Workspace reset", { description: "Everything was cleared. Taking you through onboarding again." });
          setPending(null);
          router.replace("/onboarding");
          router.refresh();
          return;
        }
        case "restore": {
          await restoreBackup(pending.backup);
          toast.success("Backup restored", { description: `${pending.backup.data.transactions.length} transactions and all other tables were replaced from ${pending.fileName}.` });
          break;
        }
      }
      setPending(null);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const pendingCopy = (() => {
    if (!pending) return { title: "", description: "", confirmLabel: "Confirm", destructive: false };
    switch (pending.kind) {
      case "scenario":
        return {
          title: `Load the “${pending.name}” demo?`,
          description:
            "This replaces your accounts, transactions, budgets, recurring payments, savings goals, categories, rules, notifications, exchange rates, and reminders with the demo dataset. Your preferences (name, currency, date format, theme) stay as they are.",
          confirmLabel: "Replace with demo scenario",
          destructive: true,
        };
      case "empty":
        return {
          title: "Start a clean workspace?",
          description:
            "All accounts, transactions, budgets, goals, schedules, and custom categories are removed and replaced with the default categories and starter rules. Preferences are kept.",
          confirmLabel: "Clear and start fresh",
          destructive: true,
        };
      case "clear-demo":
        return {
          title: "Clear demo data?",
          description:
            "Removes accounts and transactions created by demo scenarios or simulated bank connections, plus demo-created budgets, goals, schedules, and notifications. Anything you created yourself stays.",
          confirmLabel: "Clear demo data",
          destructive: false,
        };
      case "reset":
        return {
          title: "Reset the entire application?",
          description:
            "Every table in this browser is erased: preferences, accounts, transactions, budgets, recurring payments, goals, contributions, rules, notifications, exchange rates, and reminders. This cannot be undone — export a JSON backup first if you might want the data later.",
          confirmLabel: "Erase everything",
          destructive: true,
        };
      case "restore": {
        const d = pending.backup.data;
        return {
          title: `Restore from ${pending.fileName}?`,
          description: `This backup was exported ${formatters.formatDate(new Date(pending.backup.exportedAt))} and contains ${d.accounts.length} accounts, ${d.transactions.length} transactions, ${d.categories.length} categories, ${d.budgets.length} budgets, ${d.savingsGoals.length} goals, and ${d.recurringPayments.length} recurring schedules. Restoring replaces everything currently stored here in a single step.`,
          confirmLabel: "Replace with this backup",
          destructive: true,
        };
      }
      default:
        return { title: "", description: "", confirmLabel: "Confirm", destructive: false };
    }
  })();

  return (
    <div className="space-y-4">
      {/* Demo scenarios */}
      <Card className="gap-4">
        <CardHeader className="gap-1">
          <CardTitle className="flex items-center gap-2">
            <FolderOpen className="size-4 text-muted-foreground" aria-hidden />
            Demo scenarios
          </CardTitle>
          <CardDescription>
            Realistic sample workspaces generated relative to today so every chart, budget, and reminder has something to show. All sample records are tagged as
            demo and contain no real personal or banking information.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            {DEMO_SCENARIOS.map((scenario) => {
              const Icon = resolveIcon(scenario.icon);
              return (
                <div key={scenario.id} className="flex flex-col gap-3 rounded-xl border border-border p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <div>
                        <p className="text-sm font-medium">{scenario.name}</p>
                        <p className="text-[11px] text-muted-foreground">Sample dataset</p>
                      </div>
                    </div>
                    <StatusPill>Demo</StatusPill>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">{scenario.description}</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="self-start"
                    onClick={() => setPending({ kind: "scenario", scenarioId: scenario.id, name: scenario.name })}
                  >
                    <RefreshCw className="size-3.5" aria-hidden />
                    Load scenario
                  </Button>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Loading a scenario replaces the current workspace data. Exchange rates in demo scenarios are clearly labelled manual sample rates (for example 1 USD =
            122.5 BDT) and are never presented as live rates.
          </p>
        </CardContent>
      </Card>

      {/* Backup and restore */}
      <Card className="gap-4">
        <CardHeader className="gap-1">
          <CardTitle className="flex items-center gap-2">
            <DatabaseBackup className="size-4 text-muted-foreground" aria-hidden />
            Backup &amp; restore
          </CardTitle>
          <CardDescription>
            Your ledger lives only in this browser. Export a JSON backup regularly, or before clearing browser data or moving to another device.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-2 rounded-xl border border-border p-4">
              <p className="flex items-center gap-2 text-sm font-medium">
                <FileJson className="size-4 text-primary" aria-hidden />
                Export JSON backup
              </p>
              <p className="flex-1 text-xs leading-relaxed text-muted-foreground">
                Downloads every table and preference in one versioned file ({data.transactions.length} transactions currently). Keep it somewhere safe.
              </p>
              <Button type="button" variant="outline" size="sm" className="self-start" disabled={backupBusy !== null} onClick={() => void exportJson()}>
                {backupBusy === "export-json" ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Download className="size-3.5" aria-hidden />}
                Export backup
              </Button>
            </div>
            <div className="flex flex-col gap-2 rounded-xl border border-border p-4">
              <p className="flex items-center gap-2 text-sm font-medium">
                <Upload className="size-4 text-primary" aria-hidden />
                Restore from JSON backup
              </p>
              <p className="flex-1 text-xs leading-relaxed text-muted-foreground">
                The file is validated against the backup format first, then shown as a summary before anything is replaced. Restores run in one transaction — if
                writing fails, your current data stays untouched.
              </p>
              <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => fileInputRef.current?.click()}>
                <FileJson className="size-3.5" aria-hidden />
                Choose backup file
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                aria-label="Choose a PocketLedger JSON backup"
                onChange={(event) => void onBackupFile(event.target.files?.[0])}
              />
            </div>
          </div>
          {restoreError ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {restoreError}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* CSV exports */}
      <Card className="gap-4">
        <CardHeader className="gap-1">
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="size-4 text-muted-foreground" aria-hidden />
            CSV exports
          </CardTitle>
          <CardDescription>Spreadsheet-friendly files generated in your browser. Nothing is uploaded anywhere.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={backupBusy !== null || data.transactions.length === 0} onClick={exportAllCsv}>
            {backupBusy === "export-csv" ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Download className="size-3.5" aria-hidden />}
            All transactions ({data.transactions.length})
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={backupBusy !== null || data.transactions.length === 0} onClick={exportMonthlyCsv}>
            {backupBusy === "export-monthly" ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Download className="size-3.5" aria-hidden />}
            Monthly summary ({base})
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setPending({ kind: "empty" })}>
            Start empty workspace
          </Button>
        </CardContent>
      </Card>

      {/* Danger zone */}
      <Card className="gap-4 border-destructive/25">
        <CardHeader className="gap-1">
          <CardTitle className="flex items-center gap-2 text-destructive">
            <ShieldAlert className="size-4" aria-hidden />
            Demo data &amp; reset
          </CardTitle>
          <CardDescription>Careful actions. Confirmation dialogs explain exactly what will be removed before anything happens.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Button type="button" variant="outline" size="sm" onClick={() => setPending({ kind: "clear-demo" })}>
            <Trash2 className="size-3.5" aria-hidden />
            Clear demo data
          </Button>
          <Button type="button" variant="destructive" size="sm" onClick={() => setPending({ kind: "reset" })}>
            <Trash2 className="size-3.5" aria-hidden />
            Reset application data
          </Button>
          <p className="w-full text-[11px] leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">Clear demo data</span> removes seeded records and simulated bank accounts but keeps anything you created.{" "}
            <span className="font-medium text-foreground">Reset</span> wipes every table and restarts onboarding.
          </p>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setPending(null);
        }}
        title={pendingCopy.title}
        description={pendingCopy.description}
        confirmLabel={pendingCopy.confirmLabel}
        destructive={pendingCopy.destructive}
        onConfirm={runPending}
      >
        {busy ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
            Working on your local data…
          </p>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
