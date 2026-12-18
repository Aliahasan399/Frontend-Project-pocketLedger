"use client";

import { useMemo, useRef, useState } from "react";
import { LoaderCircle, Sparkles, Zap } from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/hooks/use-app-data";
import { useFormatters } from "@/hooks/use-format";
import { useUIStore } from "@/stores/ui-store";
import { parseAmountInput } from "@/lib/formatting/money";
import { todayIso } from "@/lib/formatting/date";
import { errorMessage } from "@/lib/errors";
import { suggestCategory } from "@/lib/calculations/categorization";
import { createTransaction, findLikelyDuplicate } from "@/lib/repositories/transactions";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/components/shared/atoms";

const PREFERRED_CATEGORY_IDS = [
  "cat-food-dining",
  "cat-groceries",
  "cat-transportation",
  "cat-shopping",
  "cat-utilities",
  "cat-entertainment",
];

export function QuickExpenseDialog() {
  const open = useUIStore((state) => state.quickExpenseOpen);
  const setOpen = useUIStore((state) => state.setQuickExpenseOpen);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto p-5 sm:max-w-md sm:p-6">
        {/* Content mounts fresh each time the dialog opens, so no reset effect is needed. */}
        <QuickExpenseForm onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Fast path for small everyday purchases: amount, what it was, and a category
 * row that already has the rule-suggested option selected. Everything else
 * falls back to sensible defaults and can be expanded into the full form.
 */
function QuickExpenseForm({ onClose }: { onClose: () => void }) {
  const data = useAppData();
  const formatters = useFormatters();
  const openTransactionDialog = useUIStore((state) => state.openTransactionDialog);

  const accounts = useMemo(() => (data?.accounts ?? []).filter((account) => !account.archived), [data]);
  const expenseCategories = useMemo(() => (data?.categories ?? []).filter((category) => category.type === "expense"), [data]);
  const defaultAccount =
    accounts.find((account) => account.currency === formatters.prefs.baseCurrency) ?? accounts[0];

  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [accountId, setAccountId] = useState(defaultAccount?.id ?? "");
  // `null` means "follow the rule suggestion"; a string (even "") is the user's explicit choice.
  const [manualCategoryId, setManualCategoryId] = useState<string | null>(null);
  const [error, setError] = useState<{ field: "amount" | "description" | "form"; message: string } | null>(null);
  const [duplicate, setDuplicate] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const forceRef = useRef(false);

  const suggestion = useMemo(() => {
    if (!data) return null;
    return suggestCategory({ merchant: description, description, type: "expense" }, data.categorizationRules, data.categories);
  }, [data, description]);

  const categoryId = manualCategoryId !== null ? manualCategoryId : (suggestion?.categoryId ?? "");
  const activeAccount = accounts.find((account) => account.id === accountId) ?? accounts[0];
  const symbol = formatters.symbol(activeAccount?.currency);

  const quickCategories = useMemo(() => {
    const byId = new Map(expenseCategories.map((category) => [category.id, category]));
    const ordered = PREFERRED_CATEGORY_IDS.map((id) => byId.get(id)).filter(
      (category): category is NonNullable<typeof category> => Boolean(category),
    );
    for (const category of expenseCategories) {
      if (!ordered.some((item) => item.id === category.id)) ordered.push(category);
    }
    const suggested = suggestion ? ordered.find((category) => category.id === suggestion.categoryId) : undefined;
    const finalOrder = suggested ? [suggested, ...ordered.filter((category) => category.id !== suggested.id)] : ordered;
    return finalOrder.slice(0, 7);
  }, [expenseCategories, suggestion]);

  const expandToFullForm = () => {
    const parsed = parseAmountInput(amount);
    openTransactionDialog({
      defaults: {
        type: "expense",
        amountMinor: parsed && parsed > 0 ? parsed : undefined,
        description: description.trim(),
        merchant: description.trim(),
        categoryId: categoryId || null,
        accountId: activeAccount?.id,
        date: todayIso(),
      },
    });
    onClose();
  };

  const save = async () => {
    setError(null);
    if (!activeAccount) {
      setError({ field: "form", message: "Create an account before adding expenses." });
      return;
    }
    const parsed = parseAmountInput(amount);
    if (parsed === null) {
      setError({ field: "amount", message: "Enter an amount, for example 250" });
      return;
    }
    if (parsed <= 0) {
      setError({ field: "amount", message: "Amount must be greater than zero" });
      return;
    }
    if (!description.trim()) {
      setError({ field: "description", message: "What did you buy?" });
      return;
    }
    setSaving(true);
    try {
      const input = {
        type: "expense" as const,
        description: description.trim(),
        merchant: description.trim(),
        amountMinor: parsed,
        currency: activeAccount.currency,
        categoryId: categoryId || null,
        accountId: activeAccount.id,
        date: todayIso(),
        notes: "",
        tags: [],
      };
      if (!forceRef.current) {
        const existing = await findLikelyDuplicate(input);
        if (existing) {
          setDuplicate(
            `You already recorded “${existing.description}” for ${formatters.formatMoney(existing.amountMinor, existing.currency)} today.`,
          );
          setSaving(false);
          return;
        }
      }
      forceRef.current = false;
      await createTransaction(input);
      toast.success("Expense added", {
        description: `${formatters.formatMoney(parsed, activeAccount.currency)} · ${description.trim()}`,
      });
      onClose();
    } catch (err) {
      setError({ field: "form", message: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const saveAnyway = () => {
    forceRef.current = true;
    setDuplicate(null);
    void save();
  };

  return (
    <>
      <DialogHeader className="mb-4">
        <DialogTitle className="flex items-center gap-2 text-lg">
          <Zap className="size-4 text-primary" aria-hidden />
          Quick expense
        </DialogTitle>
        <DialogDescription>Log a purchase now — the date, account, and category are already filled in.</DialogDescription>
      </DialogHeader>

      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="quick-amount">Amount ({activeAccount?.currency ?? formatters.prefs.baseCurrency})</Label>
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xl font-medium text-muted-foreground">{symbol}</span>
            <Input
              id="quick-amount"
              inputMode="decimal"
              autoComplete="off"
              autoFocus
              placeholder="0"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              aria-invalid={error?.field === "amount"}
              className="tabular h-14 pl-10 text-2xl font-semibold"
            />
          </div>
          {error?.field === "amount" ? <FieldError message={error.message} /> : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="quick-description">What was it for?</Label>
          <Input
            id="quick-description"
            placeholder="e.g. Lunch at the cafeteria"
            autoComplete="off"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            aria-invalid={error?.field === "description"}
          />
          {error?.field === "description" ? <FieldError message={error.message} /> : null}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Category</Label>
            {suggestion && categoryId === suggestion.categoryId ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <Sparkles className="size-3" aria-hidden />
                Suggested · {suggestion.ruleName}
              </span>
            ) : null}
          </div>
          <div role="group" aria-label="Expense category" className="flex flex-wrap gap-1.5">
            {quickCategories.map((category) => {
              const active = categoryId === category.id;
              return (
                <button
                  key={category.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setManualCategoryId(active ? "" : category.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <span className="size-1.5 rounded-full" style={{ backgroundColor: active ? "currentColor" : category.color }} aria-hidden />
                  {category.name}
                </button>
              );
            })}
          </div>
          {suggestion && categoryId === suggestion.categoryId ? (
            <p className="text-xs leading-relaxed text-muted-foreground">{suggestion.reason}.</p>
          ) : categoryId ? null : (
            <p className="text-xs text-muted-foreground">No category selected — it will be saved as Uncategorized.</p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs">
          <span className="text-muted-foreground">Account</span>
          <select
            aria-label="Account for this expense"
            className="max-w-[65%] truncate rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            value={activeAccount?.id ?? ""}
            onChange={(event) => setAccountId(event.target.value)}
          >
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name} · {account.currency}
              </option>
            ))}
          </select>
        </div>

        {duplicate ? (
          <div role="alert" className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs">
            <p className="font-medium text-foreground">Looks like a duplicate</p>
            <p className="text-muted-foreground">{duplicate}</p>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setDuplicate(null)}>
                Edit
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={saveAnyway}>
                Save anyway
              </Button>
            </div>
          </div>
        ) : null}

        {error?.field === "form" ? (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error.message}
          </p>
        ) : null}

        <div className="flex flex-col gap-2 pt-1">
          <Button type="submit" size="lg" disabled={saving} className="w-full">
            {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
            Save expense
          </Button>
          <div className="flex items-center justify-between text-xs">
            <button type="button" className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" onClick={expandToFullForm}>
              More options (notes, tags, date)…
            </button>
            <button type="button" className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" onClick={onClose}>
              Cancel
            </button>
          </div>
        </div>
      </form>
    </>
  );
}
