"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  Filter,
  MoreHorizontal,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/hooks/use-app-data";
import { useFormatters } from "@/hooks/use-format";
import { useUIStore } from "@/stores/ui-store";
import { createConversionContext } from "@/lib/calculations/currency";
import { summarizeCashFlow } from "@/lib/calculations/transactions";
import { buildMonthlySummary, monthlySummaryToCsv, transactionsToCsv } from "@/lib/csv/export";
import { errorMessage } from "@/lib/errors";
import { downloadTextFile, normalizeSearch } from "@/lib/utils";
import { todayIso } from "@/lib/formatting/date";
import {
  bulkSetCategory,
  deleteTransaction,
  deleteTransactions,
  duplicateTransaction,
  restoreTransactions,
} from "@/lib/repositories/transactions";
import type { Transaction, TransactionType } from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import { ConfirmDialog, EmptyState, Money, PageHeader, StatusPill } from "@/components/shared/atoms";
import { CsvImportWizard } from "@/features/transactions/csv-import-wizard";

type SortKey = "date" | "description" | "category" | "account" | "amount" | "type";
type SortDirection = "asc" | "desc";

const TYPE_FILTERS: { value: "all" | TransactionType; label: string }[] = [
  { value: "all", label: "All types" },
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer" },
  { value: "refund", label: "Refund" },
];

const TYPE_STYLES: Record<TransactionType, string> = {
  expense: "bg-muted text-muted-foreground",
  income: "bg-success/10 text-success",
  transfer: "bg-info/10 text-info",
  refund: "bg-warning/15 text-warning",
};

function signedAmount(tx: Transaction): number {
  return tx.type === "expense" || tx.type === "transfer" ? -tx.amountMinor : tx.amountMinor;
}

export function TransactionsView() {
  const data = useAppData();
  const formatters = useFormatters();
  const router = useRouter();
  const searchParams = useSearchParams();
  const openTransactionDialog = useUIStore((state) => state.openTransactionDialog);

  // Filters
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | TransactionType>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [accountFilter, setAccountFilter] = useState<string>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  // Table state
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [pageState, setPageState] = useState<{ signature: string; page: number }>({ signature: "", page: 1 });
  const [pageSize, setPageSize] = useState(12);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Dialogs
  const [importOpen, setImportOpen] = useState(false);
  const [bulkCategoryOpen, setBulkCategoryOpen] = useState(false);
  const [bulkCategoryId, setBulkCategoryId] = useState<string>("");
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const lastQueryRef = useRef("");

  // Adopt filters encoded in the URL (from dashboard links, command palette, quick actions).
  const searchKey = searchParams.toString();
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- URL query params are an external source; when they change the form fields adopt them */
    const params = new URLSearchParams(searchKey);
    const initialised = lastQueryRef.current !== "";
    lastQueryRef.current = searchKey;

    const q = params.get("q");
    const type = params.get("type");
    const category = params.get("category");
    const account = params.get("account");
    const from = params.get("from");
    const to = params.get("to");
    const tag = params.get("tag");

    if (q !== null) setQuery(q);
    if (type && ["expense", "income", "transfer", "refund"].includes(type)) setTypeFilter(type as TransactionType);
    if (category) {
      setCategoryFilter(category);
      if (["all", "none"].includes(category)) setTypeFilter("all");
    }
    if (account) setAccountFilter(account);
    if (from) setFromDate(from);
    if (to) setToDate(to);
    if (tag) setTagFilter(tag);
    if (!initialised && (q || type || from || to || category || account)) setShowFilters(true);

    if (params.get("import") === "1") {
      setImportOpen(true);
      router.replace("/app/transactions", { scroll: false });
    }
    if (params.get("new") === "1" || params.get("new") === "expense") {
      openTransactionDialog({ defaults: { type: "expense" } });
      router.replace("/app/transactions", { scroll: false });
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [searchKey, router, openTransactionDialog]);

  const categoriesById = useMemo(() => new Map((data?.categories ?? []).map((category) => [category.id, category])), [data]);
  const accountsById = useMemo(() => new Map((data?.accounts ?? []).map((account) => [account.id, account])), [data]);

  const filtered = useMemo(() => {
    const transactions = data?.transactions ?? [];
    const tokens = normalizeSearch(query).split(/\s+/).filter(Boolean);
    const from = fromDate || "0000-01-01";
    const to = toDate || "9999-12-31";

    return transactions.filter((tx) => {
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (categoryFilter === "none") {
        if (tx.categoryId !== null || tx.type === "transfer") return false;
      } else if (categoryFilter !== "all" && tx.categoryId !== categoryFilter) return false;
      if (accountFilter !== "all" && tx.accountId !== accountFilter && tx.transferAccountId !== accountFilter) return false;
      if (tx.date < from || tx.date > to) return false;
      if (tagFilter && !tx.tags.includes(tagFilter)) return false;
      if (tokens.length > 0) {
        const category = tx.categoryId ? categoriesById.get(tx.categoryId) : undefined;
        const account = accountsById.get(tx.accountId);
        const haystack = normalizeSearch(
          [tx.description, tx.merchant, tx.notes, tx.tags.join(" "), category?.name ?? "", account?.name ?? "", tx.type].join(" "),
        );
        if (!tokens.every((token) => haystack.includes(token))) return false;
      }
      return true;
    });
  }, [data, query, typeFilter, categoryFilter, accountFilter, fromDate, toDate, tagFilter, categoriesById, accountsById]);

  const sorted = useMemo(() => {
    const direction = sortDirection === "asc" ? 1 : -1;
    const value = (tx: Transaction): string | number => {
      switch (sortKey) {
        case "date":
          return tx.date;
        case "description":
          return tx.description.toLowerCase();
        case "category":
          return (tx.categoryId ? categoriesById.get(tx.categoryId)?.name ?? "Uncategorized" : "Uncategorized").toLowerCase();
        case "account":
          return (accountsById.get(tx.accountId)?.name ?? "").toLowerCase();
        case "amount":
          return signedAmount(tx);
        case "type":
          return tx.type;
        default:
          return tx.date;
      }
    };
    return [...filtered].sort((a, b) => {
      const left = value(a);
      const right = value(b);
      if (typeof left === "number" && typeof right === "number") return (left - right) * direction;
      return String(left).localeCompare(String(right)) * direction || b.date.localeCompare(a.date);
    });
  }, [filtered, sortKey, sortDirection, categoriesById, accountsById]);

  // The current page is derived from a signature of every filter, so changing
  // any filter automatically starts again from page 1 without an effect.
  const filterSignature = [query, typeFilter, categoryFilter, accountFilter, fromDate, toDate, tagFilter, pageSize].join("|");
  const page = pageState.signature === filterSignature ? pageState.page : 1;
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);
  const setPage = (updater: number | ((previous: number) => number)) =>
    setPageState((previous) => {
      const base = previous.signature === filterSignature ? previous.page : 1;
      const next = typeof updater === "function" ? updater(base) : updater;
      return { signature: filterSignature, page: next };
    });

  const selectedTransactions = useMemo(
    () => (data?.transactions ?? []).filter((tx) => selected.has(tx.id)),
    [data, selected],
  );

  const context = useMemo(
    () => createConversionContext(data?.exchangeRates ?? [], data?.preferences.baseCurrency ?? "BDT"),
    [data],
  );
  const base = data?.preferences.baseCurrency ?? "BDT";

  const rangeSummary = useMemo(() => {
    const from = fromDate || "1970-01-01";
    const to = toDate || todayIso();
    return summarizeCashFlow(filtered, { start: from, end: to }, context);
  }, [filtered, fromDate, toDate, context]);

  const filterCount =
    (typeFilter !== "all" ? 1 : 0) +
    (categoryFilter !== "all" ? 1 : 0) +
    (accountFilter !== "all" ? 1 : 0) +
    (fromDate ? 1 : 0) +
    (toDate ? 1 : 0) +
    (tagFilter ? 1 : 0);

  const clearFilters = () => {
    setQuery("");
    setTypeFilter("all");
    setCategoryFilter("all");
    setAccountFilter("all");
    setFromDate("");
    setToDate("");
    setTagFilter(null);
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection(key === "date" || key === "amount" ? "desc" : "asc");
    }
  };

  const toggleSelected = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allPageSelected = pageRows.length > 0 && pageRows.every((tx) => selected.has(tx.id));
  const somePageSelected = pageRows.some((tx) => selected.has(tx.id));

  const toggleSelectPage = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allPageSelected) pageRows.forEach((tx) => next.delete(tx.id));
      else pageRows.forEach((tx) => next.add(tx.id));
      return next;
    });
  };

  const lookups = useMemo(
    () => ({ categoriesById, accountsById }),
    [categoriesById, accountsById],
  );

  const exportCsv = (transactions: Transaction[], filenameSuffix: string) => {
    if (transactions.length === 0) {
      toast.info("Nothing to export", { description: "No transactions match the current selection." });
      return;
    }
    downloadTextFile(`pocketledger-transactions-${todayIso()}-${filenameSuffix}.csv`, transactionsToCsv(transactions, lookups), "text/csv");
    toast.success(`Exported ${transactions.length} ${transactions.length === 1 ? "transaction" : "transactions"}`);
  };

  const exportMonthlySummary = () => {
    const from = fromDate || "1970-01-01";
    const to = toDate || todayIso();
    const rows = buildMonthlySummary(data?.transactions ?? [], { start: from, end: to }, context);
    if (rows.length === 0) {
      toast.info("No monthly data to summarise in this range");
      return;
    }
    downloadTextFile(`pocketledger-monthly-summary-${todayIso()}.csv`, monthlySummaryToCsv(rows, base), "text/csv");
    toast.success(`Exported ${rows.length} monthly ${rows.length === 1 ? "row" : "rows"} in ${base}`);
  };

  const onDuplicate = async (tx: Transaction) => {
    try {
      await duplicateTransaction(tx.id);
      toast.success("Transaction duplicated", { description: "A copy was saved with today's timestamp on the existing date." });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const onDeleteWithUndo = async (tx: Transaction) => {
    try {
      await deleteTransaction(tx.id);
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(tx.id);
        return next;
      });
      toast.success("Transaction deleted", {
        description: `${tx.description} · ${formatters.formatMoney(tx.amountMinor, tx.currency)}`,
        action: {
          label: "Undo",
          onClick: () => {
            void restoreTransactions([tx]).then(() => toast.success("Transaction restored"));
          },
        },
      });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const onBulkDelete = async () => {
    const removed = selectedTransactions;
    if (removed.length === 0) return;
    setBusy(true);
    try {
      await deleteTransactions(removed.map((tx) => tx.id));
      setSelected(new Set());
      setConfirmBulkDelete(false);
      toast.success(`${removed.length} ${removed.length === 1 ? "transaction" : "transactions"} deleted`, {
        description: "You can restore them straight away with Undo.",
        action: {
          label: "Undo",
          onClick: () => {
            void restoreTransactions(removed).then(() => toast.success(`${removed.length} restored`));
          },
        },
      });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const onBulkCategorize = async () => {
    if (!bulkCategoryId) return;
    setBusy(true);
    try {
      const ids = selectedTransactions.filter((tx) => tx.type !== "transfer").map((tx) => tx.id);
      const updated = await bulkSetCategory(ids, bulkCategoryId);
      const category = categoriesById.get(bulkCategoryId);
      const skipped = ids.length - updated;
      setBulkCategoryOpen(false);
      setBulkCategoryId("");
      setSelected(new Set());
      if (updated === 0) {
        toast.info("No transactions updated", { description: "The category direction did not match the selected transactions." });
      } else {
        toast.success(`${updated} ${updated === 1 ? "transaction" : "transactions"} categorized as ${category?.name ?? "category"}`, {
          description: skipped > 0 ? `${skipped} ${skipped === 1 ? "transaction was" : "transactions were"} skipped because the type did not match.` : undefined,
        });
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  if (!data) return null;

  const hasAnyTransactions = data.transactions.length > 0;
  const activeAccounts = data.accounts;

  const sortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="size-3.5 opacity-40" aria-hidden />;
    return sortDirection === "asc" ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden />;
  };

  const ariaSort = (key: SortKey): "ascending" | "descending" | "none" =>
    sortKey === key ? (sortDirection === "asc" ? "ascending" : "descending") : "none";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Transactions"
        description="Every expense, income entry, refund, and transfer across your accounts. Search, filter, and edit without leaving the ledger."
      >
        <Button variant="outline" onClick={() => setImportOpen(true)}>
          <Upload className="size-4" aria-hidden />
          Import CSV
        </Button>
        <Button onClick={() => openTransactionDialog({ defaults: { type: "expense" } })}>
          <Plus className="size-4" aria-hidden />
          Add transaction
        </Button>
      </PageHeader>

      {/* Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search description, merchant, category, tags, notes…"
              className="h-9 bg-card pl-9"
              aria-label="Search transactions"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant={showFilters || filterCount > 0 ? "secondary" : "outline"} onClick={() => setShowFilters((value) => !value)} aria-expanded={showFilters}>
              <Filter className="size-4" aria-hidden />
              Filters
              {filterCount > 0 ? <span className="tabular rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">{filterCount}</span> : null}
            </Button>
            {filterCount > 0 || query ? (
              <Button type="button" variant="ghost" onClick={clearFilters}>
                <X className="size-4" aria-hidden />
                Clear
              </Button>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline">
                  <Download className="size-4" aria-hidden />
                  Export
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel>Export as CSV</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => exportCsv(sorted, "filtered")}>
                  <FileSpreadsheet className="size-4" aria-hidden />
                  All filtered ({sorted.length})
                </DropdownMenuItem>
                <DropdownMenuItem disabled={selectedTransactions.length === 0} onSelect={() => exportCsv(selectedTransactions, "selected")}>
                  <Check className="size-4" aria-hidden />
                  Selected ({selectedTransactions.length})
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={exportMonthlySummary}>
                  <ReceiptText className="size-4" aria-hidden />
                  Monthly summary ({base})
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {showFilters ? (
          <Card className="py-3">
            <CardContent className="grid gap-3 px-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="space-y-1">
                <Label htmlFor="filter-type" className="text-xs text-muted-foreground">Type</Label>
                <Select value={typeFilter} onValueChange={(value) => setTypeFilter(value as "all" | TransactionType)}>
                  <SelectTrigger id="filter-type" className="w-full" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TYPE_FILTERS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="filter-category" className="text-xs text-muted-foreground">Category</Label>
                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger id="filter-category" className="w-full" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All categories</SelectItem>
                    <SelectItem value="none">Uncategorized</SelectItem>
                    {data.categories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name} · {category.type}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="filter-account" className="text-xs text-muted-foreground">Account</Label>
                <Select value={accountFilter} onValueChange={setAccountFilter}>
                  <SelectTrigger id="filter-account" className="w-full" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All accounts</SelectItem>
                    {activeAccounts.map((account) => (
                      <SelectItem key={account.id} value={account.id}>
                        {account.name}
                        {account.archived ? " (archived)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="filter-from" className="text-xs text-muted-foreground">From date</Label>
                <Input id="filter-from" type="date" className="h-7 text-xs" value={fromDate} max={toDate || undefined} onChange={(event) => setFromDate(event.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="filter-to" className="text-xs text-muted-foreground">To date</Label>
                <Input id="filter-to" type="date" className="h-7 text-xs" value={toDate} min={fromDate || undefined} onChange={(event) => setToDate(event.target.value)} />
              </div>
              {tagFilter ? (
                <div className="sm:col-span-2 lg:col-span-5">
                  <StatusPill tone="info">
                    Tag: {tagFilter}
                    <button type="button" onClick={() => setTagFilter(null)} className="ml-1 rounded-full p-0.5 hover:bg-info/20" aria-label="Remove tag filter">
                      <X className="size-3" aria-hidden />
                    </button>
                  </StatusPill>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </div>

      {/* Summary strip */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
        <span>
          <span className="tabular font-medium text-foreground">{sorted.length}</span> {sorted.length === 1 ? "transaction" : "transactions"} match
          {sorted.length !== data.transactions.length ? ` of ${data.transactions.length}` : ""}
        </span>
        <span>
          Income <span className="tabular font-medium text-success">{formatters.formatMoney(rangeSummary.incomeMinor, base)}</span>
        </span>
        <span>
          Net expenses <span className="tabular font-medium text-foreground">{formatters.formatMoney(rangeSummary.expensesMinor, base)}</span>
        </span>
        <span className="text-[11px]">Transfers excluded from totals{rangeSummary.unconvertedCount > 0 ? ` · ${rangeSummary.unconvertedCount} unconverted foreign ${rangeSummary.unconvertedCount === 1 ? "transaction" : "transactions"} not included` : ""}.</span>
      </div>

      {/* Bulk action bar */}
      {selected.size > 0 ? (
        <div className="sticky top-16 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-primary/25 bg-card px-3 py-2 shadow-sm">
          <span className="text-sm font-medium">
            <span className="tabular">{selected.size}</span> selected
          </span>
          <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Clear selection
          </Button>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <Button type="button" size="sm" variant="outline" onClick={() => exportCsv(selectedTransactions, "selected")}>
              <Download className="size-3.5" aria-hidden />
              Export
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => { setBulkCategoryId(""); setBulkCategoryOpen(true); }}>
              <Pencil className="size-3.5" aria-hidden />
              Categorize
            </Button>
            <Button type="button" size="sm" variant="destructive" onClick={() => setConfirmBulkDelete(true)}>
              <Trash2 className="size-3.5" aria-hidden />
              Delete
            </Button>
          </div>
        </div>
      ) : null}

      {/* Content */}
      {!hasAnyTransactions ? (
        <Card className="py-2">
          <CardContent className="pt-6">
            <EmptyState
              icon={ReceiptText}
              title="No transactions yet"
              description="Record your first expense or income entry, import a CSV exported from your bank, or load sample data from Settings → Data to explore the workspace."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => openTransactionDialog({ defaults: { type: "expense" } })}>
                    <Plus className="size-4" aria-hidden />
                    Add transaction
                  </Button>
                  <Button variant="outline" onClick={() => setImportOpen(true)}>
                    <Upload className="size-4" aria-hidden />
                    Import CSV
                  </Button>
                </div>
              }
            />
          </CardContent>
        </Card>
      ) : sorted.length === 0 ? (
        <Card className="py-2">
          <CardContent className="pt-6">
            <EmptyState
              icon={Filter}
              title="No transactions match these filters"
              description="Try a different search term, widen the date range, or clear the active filters to see everything again."
              action={
                <Button variant="outline" onClick={clearFilters}>
                  <RotateCcw className="size-4" aria-hidden />
                  Clear all filters
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Desktop table */}
          <Card className="hidden gap-0 overflow-hidden py-0 md:block">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allPageSelected ? true : somePageSelected ? "indeterminate" : false}
                      onCheckedChange={toggleSelectPage}
                      aria-label="Select all transactions on this page"
                    />
                  </TableHead>
                  <TableHead aria-sort={ariaSort("date")}>
                    <button type="button" className="inline-flex items-center gap-1 font-medium hover:text-foreground" onClick={() => toggleSort("date")}>
                      Date {sortIcon("date")}
                    </button>
                  </TableHead>
                  <TableHead aria-sort={ariaSort("description")}>
                    <button type="button" className="inline-flex items-center gap-1 font-medium hover:text-foreground" onClick={() => toggleSort("description")}>
                      Description {sortIcon("description")}
                    </button>
                  </TableHead>
                  <TableHead aria-sort={ariaSort("category")}>
                    <button type="button" className="inline-flex items-center gap-1 font-medium hover:text-foreground" onClick={() => toggleSort("category")}>
                      Category {sortIcon("category")}
                    </button>
                  </TableHead>
                  <TableHead aria-sort={ariaSort("account")}>
                    <button type="button" className="inline-flex items-center gap-1 font-medium hover:text-foreground" onClick={() => toggleSort("account")}>
                      Account {sortIcon("account")}
                    </button>
                  </TableHead>
                  <TableHead aria-sort={ariaSort("amount")} className="text-right">
                    <button type="button" className="inline-flex items-center gap-1 font-medium hover:text-foreground" onClick={() => toggleSort("amount")}>
                      Amount {sortIcon("amount")}
                    </button>
                  </TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map((tx) => {
                  const category = tx.categoryId ? categoriesById.get(tx.categoryId) : undefined;
                  const account = accountsById.get(tx.accountId);
                  const destination = tx.transferAccountId ? accountsById.get(tx.transferAccountId) : undefined;
                  const checked = selected.has(tx.id);
                  return (
                    <TableRow key={tx.id} data-state={checked ? "selected" : undefined} className={cn(checked && "bg-primary/[0.045]")}>
                      <TableCell>
                        <Checkbox checked={checked} onCheckedChange={() => toggleSelected(tx.id)} aria-label={`Select ${tx.description}`} />
                      </TableCell>
                      <TableCell className="tabular text-xs whitespace-nowrap text-muted-foreground">{formatters.formatDate(tx.date)}</TableCell>
                      <TableCell className="max-w-[280px]">
                        <button type="button" onClick={() => openTransactionDialog({ transactionId: tx.id })} className="block max-w-full text-left outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
                          <span className="block truncate text-sm font-medium">{tx.description}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {tx.merchant && tx.merchant !== tx.description ? `${tx.merchant} · ` : ""}
                            <span className="capitalize">{tx.type}</span>
                            {tx.tags.length > 0 ? ` · ${tx.tags.map((tag) => `#${tag}`).join(" ")}` : ""}
                          </span>
                        </button>
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1.5 text-sm">
                          {category ? (
                            <>
                              <span className="size-2 rounded-full" style={{ backgroundColor: category.color }} aria-hidden />
                              {category.name}
                            </>
                          ) : (
                            <span className="text-muted-foreground">{tx.type === "transfer" ? "Transfer" : "Uncategorized"}</span>
                          )}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-[170px] truncate text-xs text-muted-foreground">
                        {tx.type === "transfer" && destination ? `${account?.name ?? "Unknown"} → ${destination.name}` : (account?.name ?? "Unknown")}
                      </TableCell>
                      <TableCell className="text-right">
                        <Money
                          amountMinor={signedAmount(tx)}
                          currency={tx.currency}
                          signDisplay="exceptZero"
                          className={cn("text-sm font-semibold", tx.type === "income" || tx.type === "refund" ? "text-success" : "text-foreground")}
                        />
                        {tx.type !== "transfer" && tx.currency !== base ? (
                          <span className="block text-[10.5px] text-muted-foreground">{formatters.formatMoney(context.toBase(tx.amountMinor, tx.currency) ?? 0, base)}</span>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <RowMenu tx={tx} onEdit={() => openTransactionDialog({ transactionId: tx.id })} onDuplicate={() => void onDuplicate(tx)} onDelete={() => void onDeleteWithUndo(tx)} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>

          {/* Mobile cards */}
          <ul className="space-y-2 md:hidden">
            {pageRows.map((tx) => {
              const category = tx.categoryId ? categoriesById.get(tx.categoryId) : undefined;
              const account = accountsById.get(tx.accountId);
              const destination = tx.transferAccountId ? accountsById.get(tx.transferAccountId) : undefined;
              const checked = selected.has(tx.id);
              return (
                <li key={tx.id} className={cn("rounded-xl border bg-card p-3", checked ? "border-primary/40 bg-primary/[0.03]" : "border-border")}>
                  <div className="flex items-start gap-3">
                    <Checkbox checked={checked} onCheckedChange={() => toggleSelected(tx.id)} aria-label={`Select ${tx.description}`} className="mt-1" />
                    <button type="button" onClick={() => openTransactionDialog({ transactionId: tx.id })} className="min-w-0 flex-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
                      <span className="flex items-start justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{tx.description}</span>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                            {category?.name ?? (tx.type === "transfer" ? "Transfer" : "Uncategorized")} · {formatters.formatDate(tx.date)}
                          </span>
                        </span>
                        <Money
                          amountMinor={signedAmount(tx)}
                          currency={tx.currency}
                          signDisplay="exceptZero"
                          className={cn("shrink-0 text-sm font-semibold", tx.type === "income" || tx.type === "refund" ? "text-success" : "text-foreground")}
                        />
                      </span>
                      <span className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary" className={cn("h-5 px-1.5 text-[10px] capitalize", TYPE_STYLES[tx.type])}>{tx.type}</Badge>
                        <span className="max-w-[200px] truncate text-[11px] text-muted-foreground">
                          {tx.type === "transfer" && destination ? `${account?.name ?? "Unknown"} → ${destination.name}` : (account?.name ?? "Unknown")}
                        </span>
                      </span>
                    </button>
                    <RowMenu tx={tx} onEdit={() => openTransactionDialog({ transactionId: tx.id })} onDuplicate={() => void onDuplicate(tx)} onDelete={() => void onDeleteWithUndo(tx)} />
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Pagination */}
          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <p className="text-xs text-muted-foreground">
              Showing <span className="tabular font-medium text-foreground">{(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, sorted.length)}</span> of{" "}
              <span className="tabular font-medium text-foreground">{sorted.length}</span>
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span>Rows</span>
                <Select value={String(pageSize)} onValueChange={(value) => setPageSize(Number(value))}>
                  <SelectTrigger size="sm" className="w-[70px]" aria-label="Rows per page">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[12, 25, 50].map((size) => (
                      <SelectItem key={size} value={String(size)}>
                        {size}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-1">
                <Button type="button" variant="outline" size="icon-sm" disabled={safePage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} aria-label="Previous page">
                  <ChevronLeft className="size-4" aria-hidden />
                </Button>
                <span className="tabular min-w-[76px] text-center text-xs text-muted-foreground">
                  Page {safePage} of {totalPages}
                </span>
                <Button type="button" variant="outline" size="icon-sm" disabled={safePage >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))} aria-label="Next page">
                  <ChevronRight className="size-4" aria-hidden />
                </Button>
              </div>
            </div>
          </div>
        </>
      )}

      <CsvImportWizard open={importOpen} onOpenChange={setImportOpen} />

      {/* Bulk categorize dialog */}
      <Dialog open={bulkCategoryOpen} onOpenChange={setBulkCategoryOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change category for {selected.size} selected</DialogTitle>
            <DialogDescription>
              Only transactions whose direction matches the category (income or expense) are updated. Transfers are skipped.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="bulk-category">New category</Label>
            <Select value={bulkCategoryId} onValueChange={setBulkCategoryId}>
              <SelectTrigger id="bulk-category" className="w-full">
                <SelectValue placeholder="Choose a category" />
              </SelectTrigger>
              <SelectContent>
                {data.categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name} · {category.type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setBulkCategoryOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void onBulkCategorize()} disabled={!bulkCategoryId || busy}>
              Apply category
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmBulkDelete}
        onOpenChange={setConfirmBulkDelete}
        title={`Delete ${selected.size} ${selected.size === 1 ? "transaction" : "transactions"}?`}
        description="They will be removed from balances, budgets, and reports immediately. You can undo this straight from the toast."
        confirmLabel="Delete transactions"
        destructive
        onConfirm={onBulkDelete}
      />
    </div>
  );
}

function RowMenu({
  tx,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  tx: Transaction;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Actions for ${tx.description}`}>
          <MoreHorizontal className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil className="size-4" aria-hidden />
          Edit details
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onDuplicate}>
          <Copy className="size-4" aria-hidden />
          Duplicate
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <Trash2 className="size-4" aria-hidden />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Exported so tests can reuse the same signed-amount convention as the table. */
export { signedAmount };
