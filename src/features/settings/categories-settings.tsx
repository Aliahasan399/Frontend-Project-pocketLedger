"use client";

import { useId, useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/hooks/use-app-data";
import { useFormatters } from "@/hooks/use-format";
import { CATEGORY_PALETTE } from "@/constants/categories";
import { ICON_KEYS } from "@/lib/icons";
import { errorMessage } from "@/lib/errors";
import { deleteCategory, createCategory, updateCategory, type CategoryInput } from "@/lib/repositories/categories";
import { applyRuleToExisting, createRule, deleteRule, updateRule, type RuleInput } from "@/lib/repositories/rules";
import { normalizeSearch } from "@/lib/utils";
import type { Category, CategoryType, CategorizationRule, MatchField, MatchType } from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  CategoryLabel,
  ColorSwatchPicker,
  ConfirmDialog,
  EmptyState,
  FieldError,
  IconGlyph,
  IconPicker,
  StatusPill,
} from "@/components/shared/atoms";

export interface CategoryUsageCounts {
  transactions: number;
  budgets: number;
  recurring: number;
  rules: number;
  total: number;
}

function computeUsage(data: NonNullable<ReturnType<typeof useAppData>>): Map<string, CategoryUsageCounts> {
  const map = new Map<string, CategoryUsageCounts>();
  const ensure = (id: string) => {
    let entry = map.get(id);
    if (!entry) {
      entry = { transactions: 0, budgets: 0, recurring: 0, rules: 0, total: 0 };
      map.set(id, entry);
    }
    return entry;
  };
  for (const tx of data.transactions) if (tx.categoryId) ensure(tx.categoryId).transactions += 1;
  for (const budget of data.budgets) if (budget.categoryId) ensure(budget.categoryId).budgets += 1;
  for (const rule of data.recurringPayments) if (rule.categoryId) ensure(rule.categoryId).recurring += 1;
  for (const rule of data.categorizationRules) ensure(rule.categoryId).rules += 1;
  for (const entry of map.values()) entry.total = entry.transactions + entry.budgets + entry.recurring + entry.rules;
  return map;
}

const FIELD_LABEL: Record<MatchField, string> = { merchant: "Merchant", description: "Description", either: "Merchant or description" };
const MATCH_LABEL: Record<MatchType, string> = { contains: "contains", equals: "is exactly", starts_with: "starts with" };

/* ------------------------------------------------------------------ */
/* Categories                                                          */
/* ------------------------------------------------------------------ */

export function CategoriesPanel({ initialQuery = "" }: { initialQuery?: string }) {
  const data = useAppData();
  const [query, setQuery] = useState(initialQuery);
  const [typeFilter, setTypeFilter] = useState<"all" | CategoryType>("all");
  const [editing, setEditing] = useState<{ open: boolean; categoryId: string | null }>({ open: false, categoryId: null });
  const [reassignTarget, setReassignTarget] = useState<Category | null>(null);
  const [reassignTo, setReassignTo] = useState("");
  const [confirmEmptyDelete, setConfirmEmptyDelete] = useState<Category | null>(null);
  const [busy, setBusy] = useState(false);

  const usage = useMemo(() => (data ? computeUsage(data) : new Map<string, CategoryUsageCounts>()), [data]);

  if (!data) return null;

  const tokens = normalizeSearch(query).split(/\s+/).filter(Boolean);
  const visible = data.categories
    .filter((category) => typeFilter === "all" || category.type === typeFilter)
    .filter((category) => tokens.every((token) => normalizeSearch(category.name).includes(token)))
    .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));

  const editingCategory = editing.categoryId ? (data.categories.find((category) => category.id === editing.categoryId) ?? null) : null;
  const editingUsage = editingCategory ? usage.get(editingCategory.id) : undefined;

  const requestDelete = (category: Category) => {
    const used = (usage.get(category.id)?.total ?? 0) > 0;
    if (used) {
      setReassignTarget(category);
      setReassignTo("");
    } else {
      setConfirmEmptyDelete(category);
    }
  };

  const confirmDeleteUnused = async () => {
    if (!confirmEmptyDelete) return;
    try {
      await deleteCategory(confirmEmptyDelete.id);
      toast.success(`Category “${confirmEmptyDelete.name}” deleted`);
      setConfirmEmptyDelete(null);
    } catch (error) {
      toast.error(errorMessage(error));
      setConfirmEmptyDelete(null);
    }
  };

  const confirmReassignDelete = async () => {
    if (!reassignTarget || !reassignTo) return;
    setBusy(true);
    try {
      const outcome = await deleteCategory(reassignTarget.id, reassignTo);
      const target = data.categories.find((category) => category.id === reassignTo);
      if ("reassigned" in outcome) {
        toast.success(`“${reassignTarget.name}” deleted`, {
          description: `Moved ${outcome.reassigned} ${outcome.reassigned === 1 ? "transaction" : "transactions"} plus related budgets, recurring items, and rules to “${target?.name ?? "the replacement category"}”.`,
        });
      } else {
        toast.success("Category deleted");
      }
      setReassignTarget(null);
      setReassignTo("");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const replacementOptions = reassignTarget ? data.categories.filter((category) => category.type === reassignTarget.type && category.id !== reassignTarget.id) : [];
  const reassignUsage = reassignTarget ? usage.get(reassignTarget.id) : undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-medium">Categories</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Default categories can be renamed, restyled, or removed. When a category is in use, you choose a replacement first so transactions, budgets,
            recurring items, and rules stay consistent.
          </p>
        </div>
        <Button size="sm" onClick={() => setEditing({ open: true, categoryId: null })} className="shrink-0">
          <Plus className="size-4" aria-hidden />
          Add category
        </Button>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search categories…"
            aria-label="Search categories"
            className="bg-card pl-9"
          />
        </div>
        <div role="group" aria-label="Filter categories by type" className="flex w-fit rounded-lg bg-muted p-0.5">
          {(["all", "expense", "income"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={typeFilter === option}
              onClick={() => setTypeFilter(option)}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                typeFilter === option ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No categories match"
          description={query ? `Nothing matches “${query.trim()}”. Try a shorter search or switch the type filter.` : "There are no categories of this type yet. Add one to get started."}
        />
      ) : (
        <ul className="divide-y divide-border/70 rounded-xl border border-border bg-card">
          {visible.map((category) => {
            const counts = usage.get(category.id);
            return (
              <li key={category.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    className="flex size-9 shrink-0 items-center justify-center rounded-lg"
                    style={{ backgroundColor: `color-mix(in srgb, ${category.color} 16%, transparent)`, color: category.color }}
                  >
                    <IconGlyph icon={category.icon} className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      <span className="truncate">{category.name}</span>
                      <StatusPill tone={category.type === "income" ? "success" : "neutral"}>{category.type}</StatusPill>
                      {category.isDefault ? <StatusPill>Default</StatusPill> : null}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {counts
                        ? `${counts.transactions} ${counts.transactions === 1 ? "transaction" : "transactions"} · ${counts.budgets} budgets · ${counts.recurring} recurring · ${counts.rules} rules`
                        : "Not used yet"}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 pl-12 sm:pl-0">
                  <Button variant="outline" size="sm" onClick={() => setEditing({ open: true, categoryId: category.id })}>
                    <Pencil className="size-3.5" aria-hidden />
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={`Delete category ${category.name}`}
                    onClick={() => requestDelete(category)}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <CategoryFormDialog
        key={editing.open ? (editing.categoryId ?? "new") : "closed"}
        open={editing.open}
        category={editingCategory}
        typeLocked={Boolean(editingCategory && (editingUsage?.transactions ?? 0) + (editingUsage?.budgets ?? 0) + (editingUsage?.recurring ?? 0) > 0)}
        onClose={() => setEditing({ open: false, categoryId: null })}
      />

      <ConfirmDialog
        open={confirmEmptyDelete !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmEmptyDelete(null);
        }}
        title={`Delete “${confirmEmptyDelete?.name ?? "category"}”?`}
        description="This category is not used by any transaction, budget, recurring payment, or rule. Deleting it cannot be undone."
        confirmLabel="Delete category"
        destructive
        onConfirm={confirmDeleteUnused}
      />

      {/* Reassign before delete */}
      <Dialog
        open={reassignTarget !== null}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setReassignTarget(null);
            setReassignTo("");
          }
        }}
      >
        <DialogContent className="gap-0 p-5 sm:max-w-md sm:p-6">
          <DialogHeader className="mb-4">
            <DialogTitle className="text-lg">Replace “{reassignTarget?.name}” first</DialogTitle>
            <DialogDescription>
              This category is used by {reassignUsage?.transactions ?? 0} transactions, {reassignUsage?.budgets ?? 0} budgets, {reassignUsage?.recurring ?? 0} recurring
              items, and {reassignUsage?.rules ?? 0} rules. Pick another {reassignTarget?.type} category to move them to. Everything moves in one step.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="reassign-category">Replacement category</Label>
            <Select value={reassignTo} onValueChange={setReassignTo}>
              <SelectTrigger id="reassign-category" className="w-full">
                <SelectValue placeholder="Choose a replacement" />
              </SelectTrigger>
              <SelectContent>
                {replacementOptions.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="mt-2 flex items-start gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            <ArrowRight className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>Transactions, budgets, recurring payments, and categorization rules using “{reassignTarget?.name}” will be reassigned before the category is removed.</span>
          </div>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => { setReassignTarget(null); setReassignTo(""); }} disabled={busy}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={() => void confirmReassignDelete()} disabled={!reassignTo || busy}>
              {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
              Reassign &amp; delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CategoryFormDialog({
  open,
  category,
  typeLocked,
  onClose,
}: {
  open: boolean;
  category: Category | null;
  typeLocked: boolean;
  onClose: () => void;
}) {
  const idPrefix = useId();
  const isEdit = Boolean(category);
  const [name, setName] = useState(category?.name ?? "");
  const [type, setType] = useState<CategoryType>(category?.type ?? "expense");
  const [color, setColor] = useState(category?.color ?? CATEGORY_PALETTE[0]);
  const [icon, setIcon] = useState(category?.icon ?? "utensils");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setError(null);
    if (!name.trim()) {
      setError("Give the category a name");
      return;
    }
    setSaving(true);
    try {
      const input: CategoryInput = { name: name.trim(), type, color, icon };
      if (isEdit && category) {
        await updateCategory(category.id, input);
        toast.success("Category updated");
      } else {
        await createCategory(input);
        toast.success("Category created", { description: `${input.name} · ${type}` });
      }
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto p-5 sm:max-w-md sm:p-6">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-lg">{isEdit ? "Edit category" : "Add category"}</DialogTitle>
          <DialogDescription>Expense categories are used for spending, budgets, and expense rules; income categories for earnings and income rules.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-name`}>Name</Label>
            <Input id={`${idPrefix}-name`} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Pets" autoComplete="off" aria-invalid={Boolean(error)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-type`}>Type</Label>
            <Select value={type} onValueChange={(value) => setType(value as CategoryType)} disabled={typeLocked}>
              <SelectTrigger id={`${idPrefix}-type`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="expense">Expense</SelectItem>
                <SelectItem value="income">Income</SelectItem>
              </SelectContent>
            </Select>
            {typeLocked ? <p className="text-[11px] text-muted-foreground">This category is in use, so its type cannot be changed.</p> : null}
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Colour</p>
            <ColorSwatchPicker value={color} onChange={setColor} colors={CATEGORY_PALETTE} />
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Icon</p>
            <IconPicker value={icon} onChange={setIcon} icons={ICON_KEYS} />
          </div>
          <div className="flex items-center gap-3 rounded-lg bg-muted/50 px-3 py-2.5">
            <CategoryLabel name={name.trim() || "Preview"} color={color} icon={icon} className="text-sm font-medium" />
            <span className="ml-auto text-[11px] text-muted-foreground">Preview</span>
          </div>
          <FieldError message={error ?? undefined} />
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
              {isEdit ? "Save changes" : "Add category"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Categorization rules                                                */
/* ------------------------------------------------------------------ */

export function RulesPanel() {
  const data = useAppData();
  const [editing, setEditing] = useState<{ open: boolean; ruleId: string | null }>({ open: false, ruleId: null });
  const [deleteTarget, setDeleteTarget] = useState<CategorizationRule | null>(null);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);

  const categoriesById = useMemo(() => new Map((data?.categories ?? []).map((category) => [category.id, category])), [data]);

  if (!data) return null;

  const rules = [...data.categorizationRules].sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
  const editingRule = editing.ruleId ? (data.categorizationRules.find((rule) => rule.id === editing.ruleId) ?? null) : null;

  const toggleEnabled = async (rule: CategorizationRule, enabled: boolean) => {
    try {
      await updateRule(rule.id, {
        name: rule.name,
        field: rule.field,
        matchingType: rule.matchingType,
        matchingValue: rule.matchingValue,
        categoryId: rule.categoryId,
        priority: rule.priority,
        enabled,
      });
      toast.success(enabled ? `Rule “${rule.name}” enabled` : `Rule “${rule.name}” disabled`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const applyRule = async (rule: CategorizationRule, overwrite: boolean) => {
    setBusyRuleId(rule.id);
    try {
      const updated = await applyRuleToExisting(rule.id, { overwrite });
      if (updated === 0) {
        toast.info("No transactions changed", {
          description: overwrite
            ? "No matching transactions in the right direction were found."
            : "Every matching transaction already has a category. Use “Apply to all matches” only if you want to overwrite manual choices.",
        });
      } else {
        toast.success(`${updated} ${updated === 1 ? "transaction" : "transactions"} categorized`, {
          description: overwrite ? "Existing categories were replaced as you requested." : "Only uncategorized transactions were updated.",
        });
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusyRuleId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteRule(deleteTarget.id);
      toast.success(`Rule “${deleteTarget.name}” deleted`, { description: "Existing transaction categories were not changed." });
      setDeleteTarget(null);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 text-base font-medium">
            <Sparkles className="size-4 text-primary" aria-hidden />
            Categorization rules
          </h2>
          <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
            Deterministic keyword rules — not AI. When you type a new transaction, enabled rules are checked from the lowest priority number upward and the
            first match suggests a category with its reason. Rules only point to income or expense categories that match the transaction’s direction, and
            suggestions never overwrite a category you picked yourself.
          </p>
        </div>
        <Button size="sm" onClick={() => setEditing({ open: true, ruleId: null })} className="shrink-0">
          <Plus className="size-4" aria-hidden />
          Add rule
        </Button>
      </div>

      {rules.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No rules yet"
          description="Add a rule such as “Merchant contains uber → Transportation” and new transactions will get a suggested category with an explanation."
          action={
            <Button size="sm" onClick={() => setEditing({ open: true, ruleId: null })}>
              <Plus className="size-4" aria-hidden />
              Add your first rule
            </Button>
          }
        />
      ) : (
        <ul className="space-y-2.5">
          {rules.map((rule) => {
            const category = categoriesById.get(rule.categoryId);
            const busy = busyRuleId === rule.id;
            return (
              <li key={rule.id} className={cn("rounded-xl border border-border bg-card p-4", !rule.enabled && "opacity-70")}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium">{rule.name}</p>
                      <StatusPill>Priority {rule.priority}</StatusPill>
                      {!rule.enabled ? <StatusPill>Disabled</StatusPill> : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      If <span className="font-medium text-foreground">{FIELD_LABEL[rule.field].toLowerCase()}</span> {MATCH_LABEL[rule.matchingType]}{" "}
                      <span className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">{rule.matchingValue}</span> →{" "}
                      {category ? <CategoryLabel name={category.name} color={category.color} icon={category.icon} className="inline-flex align-middle text-xs" /> : <span>Missing category</span>}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <div className="mr-1 flex items-center gap-2">
                      <Switch
                        checked={rule.enabled}
                        onCheckedChange={(checked) => void toggleEnabled(rule, checked)}
                        aria-label={`${rule.enabled ? "Disable" : "Enable"} rule ${rule.name}`}
                      />
                    </div>
                    <Button type="button" size="sm" variant="outline" disabled={busy || !rule.enabled} onClick={() => void applyRule(rule, false)}>
                      {busy ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Check className="size-3.5" aria-hidden />}
                      Apply to uncategorized
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`More actions for rule ${rule.name}`}>
                          <MoreHorizontal className="size-4" aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-56">
                        <DropdownMenuItem onSelect={() => setEditing({ open: true, ruleId: rule.id })}>
                          <Pencil className="size-4" aria-hidden />
                          Edit rule
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={busy || !rule.enabled} onSelect={() => void applyRule(rule, true)}>
                          <Sparkles className="size-4" aria-hidden />
                          Apply to all matches (overwrite)
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => setDeleteTarget(rule)}>
                          <Trash2 className="size-4" aria-hidden />
                          Delete rule
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        <span className="font-medium text-foreground">Applying a rule to existing data:</span> “Apply to uncategorized” only fills transactions with no category.
        Overwriting existing categories requires the explicit “Apply to all matches” action. Transfers are never categorized.
      </p>

      <RuleFormDialog
        key={editing.open ? (editing.ruleId ?? "new") : "closed"}
        open={editing.open}
        rule={editingRule}
        onClose={() => setEditing({ open: false, ruleId: null })}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Delete rule “${deleteTarget?.name ?? ""}”?`}
        description="New transactions will no longer get a suggestion from this rule. Categories already applied to existing transactions stay as they are."
        confirmLabel="Delete rule"
        destructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}

function RuleFormDialog({ open, rule, onClose }: { open: boolean; rule: CategorizationRule | null; onClose: () => void }) {
  const data = useAppData();
  const formatters = useFormatters();
  const idPrefix = useId();
  const isEdit = Boolean(rule);

  const [name, setName] = useState(rule?.name ?? "");
  const [field, setField] = useState<MatchField>(rule?.field ?? "merchant");
  const [matchingType, setMatchingType] = useState<MatchType>(rule?.matchingType ?? "contains");
  const [matchingValue, setMatchingValue] = useState(rule?.matchingValue ?? "");
  const [categoryId, setCategoryId] = useState(rule?.categoryId ?? "");
  const [priority, setPriority] = useState(String(rule?.priority ?? 10));
  const [enabled, setEnabled] = useState(rule?.enabled ?? true);
  const [errors, setErrors] = useState<{ name?: string; matchingValue?: string; categoryId?: string; priority?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  const categories = data?.categories ?? [];
  const previewCategory = categories.find((category) => category.id === categoryId);

  const submit = async () => {
    setErrors({});
    const next: typeof errors = {};
    if (!name.trim()) next.name = "Name the rule";
    if (!matchingValue.trim()) next.matchingValue = "Enter the text to look for";
    if (!categoryId) next.categoryId = "Choose a category";
    const priorityNumber = Number(priority);
    if (!Number.isInteger(priorityNumber) || priorityNumber < 0 || priorityNumber > 9999) next.priority = "Use a whole number from 0 to 9999";
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }
    setSaving(true);
    try {
      const input: RuleInput = {
        name: name.trim(),
        field,
        matchingType,
        matchingValue: matchingValue.trim(),
        categoryId,
        priority: priorityNumber,
        enabled,
      };
      if (isEdit && rule) {
        await updateRule(rule.id, input);
        toast.success("Rule updated");
      } else {
        await createRule(input);
        toast.success("Rule added", { description: `${input.name} · priority ${input.priority}` });
      }
      onClose();
    } catch (error) {
      setErrors({ form: errorMessage(error) });
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto p-5 sm:max-w-lg sm:p-6">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-lg">{isEdit ? "Edit rule" : "Add categorization rule"}</DialogTitle>
          <DialogDescription>Lower priority numbers are checked first. If two rules have the same priority, they are checked in name order.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-name`}>Rule name</Label>
            <Input id={`${idPrefix}-name`} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Uber rides" aria-invalid={Boolean(errors.name)} autoComplete="off" />
            <FieldError message={errors.name} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-field`}>Look at</Label>
              <Select value={field} onValueChange={(value) => setField(value as MatchField)}>
                <SelectTrigger id={`${idPrefix}-field`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="merchant">Merchant / payee</SelectItem>
                  <SelectItem value="description">Description</SelectItem>
                  <SelectItem value="either">Merchant or description</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-match`}>Match type</Label>
              <Select value={matchingType} onValueChange={(value) => setMatchingType(value as MatchType)}>
                <SelectTrigger id={`${idPrefix}-match`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="contains">Contains</SelectItem>
                  <SelectItem value="equals">Is exactly</SelectItem>
                  <SelectItem value="starts_with">Starts with</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-value`}>Text to match</Label>
            <Input
              id={`${idPrefix}-value`}
              value={matchingValue}
              onChange={(event) => setMatchingValue(event.target.value)}
              placeholder="e.g. uber"
              aria-invalid={Boolean(errors.matchingValue)}
              autoComplete="off"
            />
            <p className="text-[11px] text-muted-foreground">Matching ignores upper/lower case and extra spaces. No regular expressions or wildcards.</p>
            <FieldError message={errors.matchingValue} />
          </div>

          <div className="grid gap-4 sm:grid-cols-[1fr_130px]">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-category`}>Suggest category</Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger id={`${idPrefix}-category`} className="w-full" aria-invalid={Boolean(errors.categoryId)}>
                  <SelectValue placeholder="Choose a category" />
                </SelectTrigger>
                <SelectContent>
                  {(["expense", "income"] as const).map((group) => (
                    <div key={group}>
                      {categories
                        .filter((category) => category.type === group)
                        .map((category) => (
                          <SelectItem key={category.id} value={category.id}>
                            {category.name} · {category.type}
                          </SelectItem>
                        ))}
                    </div>
                  ))}
                </SelectContent>
              </Select>
              <FieldError message={errors.categoryId} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-priority`}>Priority</Label>
              <Input id={`${idPrefix}-priority`} type="number" min={0} max={9999} value={priority} onChange={(event) => setPriority(event.target.value)} aria-invalid={Boolean(errors.priority)} />
              <FieldError message={errors.priority} />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
            <div>
              <p className="text-sm font-medium">Rule enabled</p>
              <p className="text-[11px] text-muted-foreground">Disabled rules stay saved but never suggest a category.</p>
            </div>
            <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Rule enabled" />
          </div>

          <div className="rounded-lg bg-muted/50 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">Example: </span>
            when a new {previewCategory?.type === "income" ? "income" : "expense"} transaction’s {FIELD_LABEL[field].toLowerCase()} {MATCH_LABEL[matchingType]}{" "}
            “{matchingValue.trim() || "…"}”, suggest {formatters ? <span className="font-medium text-foreground">{previewCategory?.name ?? "a category"}</span> : null}. You can
            always override the suggestion.
          </div>

          {errors.form ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {errors.form}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
              {isEdit ? "Save changes" : "Add rule"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
