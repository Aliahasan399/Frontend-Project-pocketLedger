"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  FileSpreadsheet,
  FileWarning,
  LoaderCircle,
  RotateCcw,
  TriangleAlert,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/hooks/use-app-data";
import { useFormatters } from "@/hooks/use-format";
import { DomainError, errorMessage } from "@/lib/errors";
import { downloadTextFile } from "@/lib/utils";
import { formatBytes } from "@/lib/utils";
import {
  CSV_FIELD_LABELS,
  CSV_FIELD_TARGETS,
  SAMPLE_BANK_CSV,
  suggestMapping,
  validateMapping,
  type ColumnMapping,
  type CsvFieldTarget,
} from "@/lib/csv/mapping";
import { parseCsvText, readCsvFile, type ParsedCsv } from "@/lib/csv/parse";
import {
  CSV_DATE_FORMATS,
  CSV_DATE_FORMAT_LABELS,
  detectDateFormat,
  detectDuplicates,
  normalizeRows,
  type CsvDateFormat,
  type DuplicateFlag,
  type DuplicateStrategy,
  type NormalizedRow,
} from "@/lib/csv/normalize";
import { errorReportToCsv } from "@/lib/csv/export";
import { runImport, type ImportResult } from "@/lib/csv/import-service";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Money, StatusPill } from "@/components/shared/atoms";

type WizardStep = "upload" | "preview" | "mapping" | "review" | "result";

const STEPS: { id: WizardStep; label: string }[] = [
  { id: "upload", label: "Upload" },
  { id: "preview", label: "Preview" },
  { id: "mapping", label: "Map columns" },
  { id: "review", label: "Duplicates" },
  { id: "result", label: "Result" },
];

export function CsvImportWizard({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto p-5 sm:max-w-3xl sm:p-6">
        {/* Radix unmounts the dialog body on close, so each open starts from a clean wizard. */}
        <CsvImportWizardContent onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function CsvImportWizardContent({ onClose }: { onClose: () => void }) {
  const data = useAppData();
  const formatters = useFormatters();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<WizardStep>("upload");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState(0);
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);

  const [accountId, setAccountId] = useState("");
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [dateFormat, setDateFormat] = useState<CsvDateFormat | "">("");
  const [dateFormatTouched, setDateFormatTouched] = useState(false);

  const [normalized, setNormalized] = useState<NormalizedRow[]>([]);
  const [flags, setFlags] = useState<DuplicateFlag[]>([]);
  const [strategy, setStrategy] = useState<DuplicateStrategy>("skip");
  const [includeRows, setIncludeRows] = useState<Set<number>>(new Set());

  const [result, setResult] = useState<ImportResult | null>(null);

  const accounts = useMemo(() => (data?.accounts ?? []).filter((account) => !account.archived), [data]);
  const activeAccount = accounts.find((account) => account.id === accountId) ?? accounts[0];

  const reset = useCallback(() => {
    setStep("upload");
    setBusy(false);
    setError(null);
    setFileName("");
    setFileSize(0);
    setParsed(null);
    setMapping({});
    setDateFormat("");
    setDateFormatTouched(false);
    setNormalized([]);
    setFlags([]);
    setStrategy("skip");
    setIncludeRows(new Set());
    setResult(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const dateSamples = useMemo(() => {
    if (!parsed || !mapping.date) return [];
    return parsed.rows.map((row) => row[mapping.date!] ?? "").filter(Boolean).slice(0, 120);
  }, [parsed, mapping.date]);

  const detection = useMemo(() => detectDateFormat(dateSamples), [dateSamples]);

  // A detected format is used automatically only when it is unambiguous; any
  // manual choice or newly mapped date column overrides it.
  const detectedFormat: CsvDateFormat | "" = detection.candidates.length === 1 ? detection.candidates[0] : "";
  const effectiveDateFormat: CsvDateFormat | "" = dateFormatTouched ? dateFormat : detectedFormat;

  const mappingProblem = validateMapping(mapping);
  const canContinueMapping = !mappingProblem && effectiveDateFormat !== "" && Boolean(activeAccount);

  const setMappingField = (target: CsvFieldTarget, column: string | undefined) => {
    setMapping((prev) => {
      const next = { ...prev };
      if (!column) delete next[target];
      else next[target] = column;
      return next;
    });
    if (target === "date") {
      setDateFormatTouched(false);
      setDateFormat("");
    }
  };

  const onFileChosen = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const text = await readCsvFile(file);
      const parsedCsv = parseCsvText(text);
      setFileName(file.name);
      setFileSize(file.size);
      setParsed(parsedCsv);
      setMapping(suggestMapping(parsedCsv.headers));
      setStep("preview");
    } catch (err) {
      setError(errorMessage(err));
      if (fileInputRef.current) fileInputRef.current.value = "";
    } finally {
      setBusy(false);
    }
  };

  const goToReview = () => {
    if (!parsed || !activeAccount || effectiveDateFormat === "") return;
    const existingCategories = data?.categories ?? [];
    const rows = normalizeRows(parsed.rows, mapping, {
      dateFormat: effectiveDateFormat,
      defaultCurrency: activeAccount.currency,
      existingCategories,
    });
    const duplicateFlags = detectDuplicates(rows, data?.transactions ?? [], activeAccount.id);
    setNormalized(rows);
    setFlags(duplicateFlags);
    setIncludeRows(new Set());
    setStrategy("skip");
    setStep("review");
  };

  const duplicateNumbers = useMemo(() => new Set(flags.map((flag) => flag.rowNumber)), [flags]);
  const invalidRows = useMemo(() => normalized.filter((row) => row.errors.length > 0 || row.amountMinor <= 0 || !row.date), [normalized]);
  const validRows = useMemo(() => normalized.filter((row) => row.errors.length === 0 && row.amountMinor > 0 && row.date), [normalized]);
  const duplicateRows = useMemo(() => normalized.filter((row) => duplicateNumbers.has(row.rowNumber) && row.errors.length === 0), [normalized, duplicateNumbers]);

  const plannedImportCount = useMemo(() => {
    if (strategy === "skip") return validRows.length - duplicateRows.length;
    if (strategy === "import-all") return validRows.length;
    return validRows.filter((row) => !duplicateNumbers.has(row.rowNumber) || includeRows.has(row.rowNumber)).length;
  }, [strategy, validRows, duplicateRows, duplicateNumbers, includeRows]);

  const runTheImport = async () => {
    if (!activeAccount) return;
    setBusy(true);
    setError(null);
    try {
      const outcome = await runImport({
        rows: normalized,
        flags,
        strategy,
        selection: { includeRowNumbers: includeRows },
        accountId: activeAccount.id,
      });
      setResult(outcome);
      setStep("result");
      if (outcome.imported > 0) {
        toast.success(`${outcome.imported} ${outcome.imported === 1 ? "transaction" : "transactions"} imported`, {
          description: `Added to ${activeAccount.name}${outcome.skippedDuplicates > 0 ? ` · ${outcome.skippedDuplicates} duplicates skipped` : ""}.`,
        });
      } else {
        toast.info("Nothing was imported", { description: "Every valid row was treated as a duplicate." });
      }
    } catch (err) {
      setError(errorMessage(err));
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const errorReportRows = useMemo(() => {
    return {
      invalid: invalidRows.map((row) => ({ rowNumber: row.rowNumber, message: row.errors.join(" "), raw: row.raw })),
      duplicates: flags.map((flag) => ({ rowNumber: flag.rowNumber, message: `${flag.kind === "existing" ? "Duplicate of existing transaction" : "Duplicate in file"}: ${flag.message}`, raw: {} })),
    };
  }, [invalidRows, flags]);

  const stepIndex = STEPS.findIndex((item) => item.id === step);

  const downloadErrorReport = () => {
    const rows = result
      ? result.errors
      : [...errorReportRows.invalid, ...errorReportRows.duplicates];
    downloadTextFile(
      `pocketledger-import-issues-${new Date().toISOString().slice(0, 10)}.csv`,
      errorReportToCsv(rows),
      "text/csv",
    );
  };

  return (
    <>
      <DialogHeader className="mb-4">
        <DialogTitle className="text-lg">Import a bank CSV</DialogTitle>
          <DialogDescription>
            Nothing is uploaded to a server. The file is parsed and validated in this browser, then saved to IndexedDB only
            when you confirm.
          </DialogDescription>
        </DialogHeader>

        {/* Step indicator */}
        <ol className="mb-5 flex flex-wrap items-center gap-x-1 gap-y-2 text-xs" aria-label="Import progress">
          {STEPS.map((item, index) => {
            const state = index < stepIndex ? "done" : index === stepIndex ? "current" : "upcoming";
            return (
              <li key={item.id} className="flex items-center gap-1" aria-current={state === "current" ? "step" : undefined}>
                <span
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full text-[10px] font-semibold",
                    state === "done" && "bg-primary text-primary-foreground",
                    state === "current" && "bg-primary/15 text-primary ring-1 ring-primary",
                    state === "upcoming" && "bg-muted text-muted-foreground",
                  )}
                >
                  {state === "done" ? <Check className="size-3" aria-hidden /> : index + 1}
                </span>
                <span className={cn(state === "current" ? "font-medium text-foreground" : "text-muted-foreground", "hidden sm:inline")}>
                  {item.label}
                </span>
                {state === "done" ? <span className="sr-only">{item.label} complete</span> : null}
                {index < STEPS.length - 1 ? <span className="mx-1 hidden h-px w-6 bg-border sm:block" aria-hidden /> : null}
              </li>
            );
          })}
        </ol>

        {error ? (
          <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{error}</span>
          </div>
        ) : null}

        {/* STEP: Upload */}
        {step === "upload" ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-dashed border-border bg-muted/30 p-6 text-center">
              <span className="mx-auto mb-3 flex size-11 items-center justify-center rounded-full bg-background text-primary ring-1 ring-border">
                {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <FileSpreadsheet className="size-5" aria-hidden />}
              </span>
              <p className="text-sm font-medium">Choose a CSV export from your bank</p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
                Files up to 2 MB and 5,000 rows. Supports comma or semicolon separators, quoted fields, debit/credit
                columns, signed amounts, and common date formats.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <Button type="button" onClick={() => fileInputRef.current?.click()} disabled={busy}>
                  <Upload className="size-4" aria-hidden />
                  Select CSV file
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => downloadTextFile("pocketledger-sample-statement.csv", SAMPLE_BANK_CSV, "text/csv")}
                >
                  <Download className="size-4" aria-hidden />
                  Download sample CSV
                </Button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                aria-label="CSV file"
                onChange={(event) => void onFileChosen(event.target.files?.[0])}
              />
            </div>
            <ul className="grid gap-2 text-xs leading-relaxed text-muted-foreground sm:grid-cols-2">
              <li className="rounded-lg border border-border bg-card px-3 py-2">
                <span className="font-medium text-foreground">You stay in control.</span> Every column mapping and duplicate decision is shown before anything is saved.
              </li>
              <li className="rounded-lg border border-border bg-card px-3 py-2">
                <span className="font-medium text-foreground">Transfers and refunds.</span> Credit rows mentioning refund or reversal are imported as refunds that reduce spending.
              </li>
            </ul>
          </div>
        ) : null}

        {/* STEP: Preview */}
        {step === "preview" && parsed ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatBox label="File" value={fileName} hint={formatBytes(fileSize)} />
              <StatBox label="Data rows" value={String(parsed.rows.length)} hint="excluding header" />
              <StatBox label="Columns" value={String(parsed.headers.length)} hint={`delimiter “${parsed.delimiter}”`} />
              <StatBox label="Parse issues" value={String(parsed.errors.length)} hint={parsed.errors.length === 0 ? "no errors" : "see below"} />
            </div>

            {parsed.warnings.length > 0 ? (
              <ul className="space-y-1 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground">
                {parsed.warnings.map((warning) => (
                  <li key={warning} className="flex gap-1.5">
                    <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
                    {warning}
                  </li>
                ))}
              </ul>
            ) : null}

            {parsed.errors.length > 0 ? (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <p className="mb-1 font-medium">The parser reported {parsed.errors.length} issue{parsed.errors.length === 1 ? "" : "s"}:</p>
                <ul className="list-disc space-y-0.5 pl-4">
                  {parsed.errors.slice(0, 5).map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                {parsed.errors.length > 5 ? <p>…and {parsed.errors.length - 5} more.</p> : null}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <p className="text-sm font-medium">First rows</p>
              <div className="scrollbar-thin overflow-x-auto rounded-lg border border-border">
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead className="bg-muted/60 text-muted-foreground">
                    <tr>
                      {parsed.headers.map((header) => (
                        <th key={header} scope="col" className="px-2.5 py-2 font-medium whitespace-nowrap">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {parsed.rows.slice(0, 5).map((row, index) => (
                      <tr key={index}>
                        {parsed.headers.map((header) => (
                          <td key={header} className="max-w-[200px] truncate px-2.5 py-1.5">
                            {row[header]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {parsed.rows.length > 5 ? <p className="text-[11px] text-muted-foreground">Showing 5 of {parsed.rows.length} rows.</p> : null}
            </div>

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-between">
              <Button type="button" variant="outline" onClick={() => setStep("upload")}>
                <ArrowLeft className="size-4" aria-hidden />
                Choose another file
              </Button>
              <Button type="button" onClick={() => setStep("mapping")} disabled={parsed.rows.length === 0}>
                Map columns
                <ArrowRight className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        ) : null}

        {/* STEP: Mapping */}
        {step === "mapping" && parsed ? (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="import-account">Import into account</Label>
                <Select value={activeAccount?.id ?? ""} onValueChange={setAccountId}>
                  <SelectTrigger id="import-account" className="w-full">
                    <SelectValue placeholder="Choose an account" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((account) => (
                      <SelectItem key={account.id} value={account.id}>
                        {account.name} · {account.currency}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Amounts without a currency column use {activeAccount?.currency ?? "the account currency"}.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="import-date-format">Date format</Label>
                <Select
                  value={effectiveDateFormat}
                  onValueChange={(value) => {
                    setDateFormat(value as CsvDateFormat);
                    setDateFormatTouched(true);
                  }}
                >
                  <SelectTrigger id="import-date-format" className="w-full" aria-invalid={mapping.date !== undefined && effectiveDateFormat === ""}>
                    <SelectValue placeholder="Choose a date format" />
                  </SelectTrigger>
                  <SelectContent>
                    {CSV_DATE_FORMATS.map((format) => (
                      <SelectItem key={format} value={format}>
                        {CSV_DATE_FORMAT_LABELS[format]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {mapping.date ? (
                  detection.ambiguous ? (
                    <p className="flex items-start gap-1.5 text-xs leading-relaxed text-[color-mix(in_oklch,var(--warning),black_25%)] dark:text-warning">
                      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      Dates like 03/04/2026 could be 3 April or 4 March. Pick the format your bank uses — nothing is guessed.
                    </p>
                  ) : detection.candidates.length === 1 ? (
                    <p className="text-xs text-muted-foreground">
                      Detected <span className="font-medium text-foreground">{CSV_DATE_FORMAT_LABELS[detection.candidates[0]]}</span> from the column values. You can change it.
                    </p>
                  ) : dateSamples.length > 0 ? (
                    <p className="flex items-start gap-1.5 text-xs leading-relaxed text-[color-mix(in_oklch,var(--warning),black_25%)] dark:text-warning">
                      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      These dates do not match any supported format. Check the Date column or choose a format manually.
                    </p>
                  ) : null
                ) : (
                  <p className="text-xs text-muted-foreground">Map the Date column first, then confirm the format.</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">Column mapping</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {CSV_FIELD_TARGETS.map((target) => (
                  <MappingField
                    key={target}
                    target={target}
                    headers={parsed.headers}
                    value={mapping[target]}
                    onChange={(column) => setMappingField(target, column)}
                  />
                ))}
              </div>
              {mappingProblem ? (
                <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {mappingProblem}
                </p>
              ) : null}
              {mapping.amount && (mapping.debit || mapping.credit) ? null : !mapping.amount && !mapping.debit && !mapping.credit ? (
                <p className="text-xs text-muted-foreground">
                  Tip: most bank statements use either one signed “Amount” column, or separate “Debit” and “Credit” columns.
                </p>
              ) : null}
            </div>

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-between">
              <Button type="button" variant="outline" onClick={() => setStep("preview")}>
                <ArrowLeft className="size-4" aria-hidden />
                Back to preview
              </Button>
              <Button type="button" onClick={goToReview} disabled={!canContinueMapping}>
                Check for duplicates
                <ArrowRight className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        ) : null}

        {/* STEP: Review */}
        {step === "review" && activeAccount ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatBox label="Valid rows" value={String(validRows.length)} hint="ready to import" />
              <StatBox label="Duplicates" value={String(duplicateRows.length)} hint="need a decision" />
              <StatBox label="Invalid rows" value={String(invalidRows.length)} hint={invalidRows.length > 0 ? "will be skipped" : "none found"} />
              <StatBox label="Importing" value={String(plannedImportCount)} hint={`into ${activeAccount.name}`} tone="primary" />
            </div>

            {duplicateRows.length > 0 ? (
              <div className="space-y-2 rounded-xl border border-border p-3.5">
                <p className="text-sm font-medium">How should possible duplicates be handled?</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  A row is flagged when the same account already has a transaction with the same date, amount, direction, and
                  wording, or when it repeats an earlier row in this file.
                </p>
                <div role="radiogroup" aria-label="Duplicate handling" className="grid gap-1.5 sm:grid-cols-3">
                  {(
                    [
                      { value: "skip", label: "Skip duplicates", hint: "Recommended" },
                      { value: "review", label: "Choose each one", hint: "Tick rows to import anyway" },
                      { value: "import-all", label: "Import everything", hint: "Keep possible duplicates" },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={strategy === option.value}
                      onClick={() => setStrategy(option.value)}
                      className={cn(
                        "rounded-lg border px-3 py-2 text-left text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        strategy === option.value ? "border-primary bg-primary/5" : "border-border hover:bg-muted/60",
                      )}
                    >
                      <span className="block font-medium text-foreground">{option.label}</span>
                      <span className="text-muted-foreground">{option.hint}</span>
                    </button>
                  ))}
                </div>

                {strategy === "review" ? (
                  <ul className="scrollbar-thin mt-2 max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-border p-2">
                    {duplicateRows.map((row) => (
                      <li key={row.rowNumber} className="flex items-start gap-2 text-xs">
                        <Checkbox
                          id={`dup-${row.rowNumber}`}
                          checked={includeRows.has(row.rowNumber)}
                          onCheckedChange={(checked) =>
                            setIncludeRows((prev) => {
                              const next = new Set(prev);
                              if (checked === true) next.add(row.rowNumber);
                              else next.delete(row.rowNumber);
                              return next;
                            })
                          }
                          aria-label={`Import row ${row.rowNumber} anyway`}
                        />
                        <label htmlFor={`dup-${row.rowNumber}`} className="flex-1 cursor-pointer leading-snug">
                          <span className="font-medium">Row {row.rowNumber}:</span> {row.description} ·{" "}
                          <span className="tabular">{formatters.formatMoney(row.amountMinor, row.currency ?? activeAccount.currency)}</span> on {row.date}
                          <span className="block text-muted-foreground">
                            {flags.find((flag) => flag.rowNumber === row.rowNumber)?.message}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : validRows.length > 0 ? (
              <p className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-xs text-foreground">
                <Check className="size-4 text-success" aria-hidden />
                No duplicates found in this file or in the selected account.
              </p>
            ) : null}

            {invalidRows.length > 0 ? (
              <div className="space-y-1.5 rounded-xl border border-warning/40 bg-warning/[0.07] p-3.5">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <FileWarning className="size-4 text-warning" aria-hidden />
                  {invalidRows.length} row{invalidRows.length === 1 ? "" : "s"} cannot be imported
                </p>
                <ul className="max-h-28 space-y-1 overflow-y-auto text-xs leading-relaxed text-muted-foreground">
                  {invalidRows.slice(0, 8).map((row) => (
                    <li key={row.rowNumber}>
                      <span className="font-medium text-foreground">Row {row.rowNumber}:</span> {row.errors.join(" ")}
                    </li>
                  ))}
                  {invalidRows.length > 8 ? <li>…and {invalidRows.length - 8} more in the error report.</li> : null}
                </ul>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <p className="text-sm font-medium">Normalized preview</p>
              <div className="scrollbar-thin max-h-64 overflow-auto rounded-lg border border-border">
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead className="sticky top-0 bg-muted text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-2.5 py-2 font-medium">Row</th>
                      <th scope="col" className="px-2.5 py-2 font-medium">Date</th>
                      <th scope="col" className="px-2.5 py-2 font-medium">Description</th>
                      <th scope="col" className="px-2.5 py-2 text-right font-medium">Amount</th>
                      <th scope="col" className="px-2.5 py-2 font-medium">Type</th>
                      <th scope="col" className="px-2.5 py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {normalized.slice(0, 12).map((row) => {
                      const invalid = row.errors.length > 0 || row.amountMinor <= 0 || !row.date;
                      const duplicate = duplicateNumbers.has(row.rowNumber) && !invalid;
                      return (
                        <tr key={row.rowNumber} className={cn(invalid && "bg-destructive/[0.04]")}>
                          <td className="px-2.5 py-1.5 text-muted-foreground">{row.rowNumber}</td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">{row.date || "—"}</td>
                          <td className="max-w-[180px] truncate px-2.5 py-1.5">{row.description}</td>
                          <td className="px-2.5 py-1.5 text-right">
                            <Money amountMinor={row.amountMinor} currency={row.currency ?? activeAccount.currency} className="font-medium" />
                          </td>
                          <td className="px-2.5 py-1.5">
                            <Badge variant="secondary" className="capitalize">{row.type}</Badge>
                          </td>
                          <td className="px-2.5 py-1.5">
                            {invalid ? (
                              <StatusPill tone="danger">Invalid</StatusPill>
                            ) : duplicate ? (
                              <StatusPill tone="warning">Duplicate</StatusPill>
                            ) : (
                              <StatusPill tone="success">Ready</StatusPill>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Showing {Math.min(12, normalized.length)} of {normalized.length} rows.
                {errorReportRows.invalid.length + errorReportRows.duplicates.length > 0 ? (
                  <button type="button" className="ml-1.5 font-medium text-primary underline-offset-2 hover:underline" onClick={downloadErrorReport}>
                    Download issue report (CSV)
                  </button>
                ) : null}
              </p>
            </div>

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-between">
              <Button type="button" variant="outline" onClick={() => setStep("mapping")} disabled={busy}>
                <ArrowLeft className="size-4" aria-hidden />
                Back to mapping
              </Button>
              <Button type="button" onClick={() => void runTheImport()} disabled={busy || plannedImportCount === 0}>
                {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
                Import {plannedImportCount} {plannedImportCount === 1 ? "transaction" : "transactions"}
              </Button>
            </div>
            {plannedImportCount === 0 && validRows.length > 0 ? (
              <p className="text-right text-xs text-muted-foreground">
                Every valid row is currently excluded. Choose “Import everything” or tick rows to continue.
              </p>
            ) : null}
          </div>
        ) : null}

        {/* STEP: Result */}
        {step === "result" && result ? (
          <div className="space-y-5">
            <div className="rounded-xl border border-border bg-card p-5 text-center">
              <span className={cn("mx-auto mb-2 flex size-11 items-center justify-center rounded-full", result.imported > 0 ? "bg-success/10 text-success" : "bg-muted text-muted-foreground")}>
                <Check className="size-5" aria-hidden />
              </span>
              <p className="text-base font-medium">
                {result.imported > 0 ? `${result.imported} ${result.imported === 1 ? "transaction" : "transactions"} imported` : "No new transactions were imported"}
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
                {result.imported > 0
                  ? "Account balances, budgets, and reports have already been updated. A summary notification was added to your notification center."
                  : "All valid rows were skipped as duplicates. Your existing data was not changed."}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatBox label="Total rows" value={String(result.totalRows)} />
              <StatBox label="Imported" value={String(result.imported)} tone="primary" />
              <StatBox label="Skipped duplicates" value={String(result.skippedDuplicates)} />
              <StatBox label="Invalid rows" value={String(result.invalidRows.length)} />
            </div>

            {result.errors.length > 0 ? (
              <div className="rounded-lg border border-border px-3 py-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">Row-level issues ({result.errors.length})</span>
                  <Button type="button" size="sm" variant="outline" onClick={downloadErrorReport}>
                    <Download className="size-3.5" aria-hidden />
                    Download error report
                  </Button>
                </div>
                <ul className="mt-1.5 max-h-24 space-y-0.5 overflow-y-auto text-muted-foreground">
                  {result.errors.slice(0, 6).map((item, index) => (
                    <li key={`${item.rowNumber}-${index}`}>
                      Row {item.rowNumber}: {item.message}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-between">
              <Button type="button" variant="outline" onClick={reset}>
                <RotateCcw className="size-4" aria-hidden />
                Import another file
              </Button>
              <Button type="button" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        ) : null}
    </>
  );
}

function StatBox({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "primary";
}) {
  return (
    <div className={cn("rounded-lg border px-3 py-2.5", tone === "primary" ? "border-primary/30 bg-primary/5" : "border-border bg-muted/30")}>
      <p className="text-[10.5px] font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className={cn("truncate text-sm font-semibold", tone === "primary" && "text-primary")} title={value}>
        {value}
      </p>
      {hint ? <p className="truncate text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function MappingField({
  target,
  headers,
  value,
  onChange,
}: {
  target: CsvFieldTarget;
  headers: string[];
  value: string | undefined;
  onChange: (column: string | undefined) => void;
}) {
  const meta = CSV_FIELD_LABELS[target];
  const id = `map-${target}`;
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="flex items-center gap-1.5">
        {meta.label}
        {meta.required ? <span className="text-[10px] font-medium text-primary uppercase">required</span> : null}
      </Label>
      <Select value={value ?? "none"} onValueChange={(next) => onChange(next === "none" ? undefined : next)}>
        <SelectTrigger id={id} className="w-full" size="sm">
          <SelectValue placeholder="Not mapped" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">Not mapped</SelectItem>
          {headers.map((header) => (
            <SelectItem key={header} value={header}>
              {header}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-[11px] leading-snug text-muted-foreground">{meta.hint}</p>
    </div>
  );
}
