"use client";

/* eslint-disable react-hooks/incompatible-library -- react-hook-form's watch API is flagged by the React Compiler lint; this component intentionally relies on it */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, LoaderCircle, RotateCcw, Sparkles, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/hooks/use-app-data";
import { useFormatters } from "@/hooks/use-format";
import { parseAmountInput } from "@/lib/formatting/money";
import { todayIso } from "@/lib/formatting/date";
import { errorMessage } from "@/lib/errors";
import { suggestCategory, type CategorySuggestion } from "@/lib/calculations/categorization";
import { createTransaction, findLikelyDuplicate, updateTransaction, type TransactionInput } from "@/lib/repositories/transactions";
import type { Transaction, TransactionType } from "@/types/domain";
import {
  createTransactionFormSchema,
  type TransactionFormValues,
} from "@/features/transactions/transaction-form-schema";
import type { TransactionDialogDefaults } from "@/stores/ui-store";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FieldError } from "@/components/shared/atoms";

const TYPE_OPTIONS: { value: TransactionType; label: string; icon: typeof ArrowDownLeft }[] = [
  { value: "expense", label: "Expense", icon: ArrowDownLeft },
  { value: "income", label: "Income", icon: ArrowUpRight },
  { value: "transfer", label: "Transfer", icon: ArrowLeftRight },
  { value: "refund", label: "Refund", icon: RotateCcw },
];

function minorToInput(minor: number | null | undefined): string {
  if (!minor) return "";
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
}

export function TransactionForm({
  mode,
  transaction,
  defaults,
  onDone,
  onCancel,
}: {
  mode: "create" | "edit";
  transaction?: Transaction;
  defaults?: TransactionDialogDefaults;
  onDone: (info?: { transactionId: string }) => void;
  onCancel: () => void;
}) {
  const data = useAppData();
  const formatters = useFormatters();
  const idPrefix = useId();
  const accounts = useMemo(() => data?.accounts ?? [], [data]);
  const categories = useMemo(() => data?.categories ?? [], [data]);
  const rules = useMemo(() => data?.categorizationRules ?? [], [data]);

  const selectableAccounts = useMemo(
    () =>
      accounts.filter(
        (account) => !account.archived || account.id === transaction?.accountId || account.id === defaults?.accountId,
      ),
    [accounts, transaction, defaults],
  );

  const schema = useMemo(() => createTransactionFormSchema(accounts), [accounts]);
  const resolver = useMemo(() => zodResolver(schema) as unknown as Resolver<TransactionFormValues>, [schema]);

  const buildDefaults = (): TransactionFormValues => {
    if (transaction) {
      return {
        type: transaction.type,
        amount: minorToInput(transaction.amountMinor),
        accountId: transaction.accountId,
        categoryId: transaction.categoryId ?? "",
        transferAccountId: transaction.transferAccountId ?? "",
        transferAmount: minorToInput(transaction.transferAmountMinor),
        date: transaction.date,
        description: transaction.description,
        merchant: transaction.merchant,
        notes: transaction.notes,
        tags: transaction.tags.join(", "),
      };
    }
    const firstAccount =
      selectableAccounts.find((account) => account.id === defaults?.accountId) ??
      selectableAccounts.find((account) => account.currency === formatters.prefs.baseCurrency) ??
      selectableAccounts[0];
    return {
      type: defaults?.type ?? "expense",
      amount: minorToInput(defaults?.amountMinor),
      accountId: firstAccount?.id ?? "",
      categoryId: defaults?.categoryId ?? "",
      transferAccountId: "",
      transferAmount: "",
      date: defaults?.date ?? todayIso(),
      description: defaults?.description ?? "",
      merchant: defaults?.merchant ?? "",
      notes: "",
      tags: "",
    };
  };

  const form = useForm<TransactionFormValues>({ resolver, defaultValues: buildDefaults() });
  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = form;

  const type = watch("type");
  const accountId = watch("accountId");
  const transferAccountId = watch("transferAccountId");
  const categoryId = watch("categoryId");
  const merchant = watch("merchant");
  const description = watch("description");
  const amount = watch("amount");
  const dateValue = watch("date");

  const [categoryTouched, setCategoryTouched] = useState(mode === "edit");
  const [suggestion, setSuggestion] = useState<CategorySuggestion | null>(null);
  const autoCategoryRef = useRef<string | null>(null);
  const forceDuplicateRef = useRef(false);
  const [duplicateWarning, setDuplicateWarning] = useState<Transaction | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const sourceAccount = selectableAccounts.find((account) => account.id === accountId);
  const destinationAccount = selectableAccounts.find((account) => account.id === transferAccountId);
  const sourceCurrency = sourceAccount?.currency ?? formatters.prefs.baseCurrency;
  const needsTransferAmount =
    type === "transfer" && Boolean(sourceAccount && destinationAccount && sourceAccount.currency !== destinationAccount.currency);

  const directionCategories = useMemo(
    () => categories.filter((category) => (type === "income" ? category.type === "income" : category.type === "expense")),
    [categories, type],
  );

  // Suggest a category from deterministic rules while creating a new transaction.
  useEffect(() => {
    if (mode === "edit" || type === "transfer" || categoryTouched) {
      if (type === "transfer") setSuggestion(null);
      return;
    }
    const next = suggestCategory({ merchant, description, type }, rules, categories);
    setSuggestion(next);
    if (next) {
      if (categoryId !== next.categoryId) setValue("categoryId", next.categoryId, { shouldValidate: false });
      autoCategoryRef.current = next.categoryId;
    } else if (autoCategoryRef.current) {
      if (categoryId === autoCategoryRef.current) setValue("categoryId", "", { shouldValidate: false });
      autoCategoryRef.current = null;
    }
  }, [mode, type, categoryTouched, merchant, description, rules, categories, categoryId, setValue]);

  // Clear stale duplicate warnings once the user edits any relevant field.
  useEffect(() => {
    setDuplicateWarning(null);
  }, [type, amount, accountId, dateValue, merchant, description]);

  useEffect(() => {
    if (type === "transfer" && !transferAccountId) {
      const other = selectableAccounts.find((account) => account.id !== accountId);
      if (other) setValue("transferAccountId", other.id);
    }
  }, [type, transferAccountId, accountId, selectableAccounts, setValue]);

  const selectType = (next: TransactionType) => {
    if (next === type) return;
    setValue("type", next);
    setValue("categoryId", "");
    setCategoryTouched(false);
    autoCategoryRef.current = null;
    setSuggestion(null);
    setFormError(null);
    if (next === "transfer") {
      const other = selectableAccounts.find((account) => account.id !== accountId);
      setValue("transferAccountId", other?.id ?? "");
    } else {
      setValue("transferAccountId", "");
      setValue("transferAmount", "");
    }
  };

  const onSubmit = async (values: TransactionFormValues) => {
    setFormError(null);
    const amountMinor = Math.abs(parseAmountInput(values.amount) ?? 0);
    const isTransfer = values.type === "transfer";
    const input: TransactionInput = {
      type: values.type,
      description: values.description.trim(),
      merchant: values.merchant.trim() || values.description.trim(),
      amountMinor,
      currency: accounts.find((account) => account.id === values.accountId)?.currency ?? sourceCurrency,
      categoryId: isTransfer ? null : values.categoryId || null,
      accountId: values.accountId,
      transferAccountId: isTransfer ? values.transferAccountId : null,
      transferAmountMinor: isTransfer
        ? needsTransferAmount
          ? Math.abs(parseAmountInput(values.transferAmount) ?? 0)
          : amountMinor
        : null,
      date: values.date,
      notes: values.notes.trim(),
      tags: values.tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    };

    try {
      if (!forceDuplicateRef.current && values.type !== "transfer") {
        const duplicate = await findLikelyDuplicate(
          { type: values.type, accountId: values.accountId, amountMinor, date: values.date, merchant: input.merchant, description: input.description },
          transaction?.id,
        );
        if (duplicate) {
          setDuplicateWarning(duplicate);
          return;
        }
      }
      forceDuplicateRef.current = false;

      if (mode === "edit" && transaction) {
        const updated = await updateTransaction(transaction.id, input);
        toast.success("Transaction updated", { description: "Balances, budgets, and reports now reflect the change." });
        onDone({ transactionId: updated.id });
      } else {
        const created = await createTransaction(input);
        toast.success("Transaction added", {
          description: `${formatters.formatMoney(created.amountMinor, created.currency)} · ${created.description}`,
        });
        onDone({ transactionId: created.id });
      }
    } catch (error) {
      setFormError(errorMessage(error));
      toast.error(errorMessage(error));
    }
  };

  const saveAgainWithDuplicate = () => {
    forceDuplicateRef.current = true;
    setDuplicateWarning(null);
    void handleSubmit(onSubmit)();
  };

  if (selectableAccounts.length === 0) {
    return (
      <div className="space-y-4 py-4 text-sm text-muted-foreground">
        <p>You need at least one account before you can record a transaction.</p>
        <Button onClick={onCancel} variant="outline">
          Close
        </Button>
      </div>
    );
  }

  const fieldId = (name: string) => `${idPrefix}-${name}`;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div>
        <div role="radiogroup" aria-label="Transaction type" className="grid grid-cols-4 gap-1.5 rounded-xl bg-muted p-1">
          {TYPE_OPTIONS.map((option) => {
            const Icon = option.icon;
            const active = type === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => selectType(option.value)}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[13px] font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{option.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_170px]">
        <div className="space-y-1.5">
          <Label htmlFor={fieldId("amount")}>Amount ({sourceCurrency})</Label>
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base font-medium text-muted-foreground">
              {formatters.symbol(sourceCurrency)}
            </span>
            <Input
              id={fieldId("amount")}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              aria-invalid={Boolean(errors.amount)}
              className="tabular h-11 pl-9 text-lg font-medium"
              {...register("amount")}
            />
          </div>
          <FieldError message={errors.amount?.message} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={fieldId("date")}>Date</Label>
          <Input id={fieldId("date")} type="date" className="h-11" aria-invalid={Boolean(errors.date)} {...register("date")} />
          <FieldError message={errors.date?.message} />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={fieldId("description")}>Description</Label>
        <Input
          id={fieldId("description")}
          placeholder={type === "income" ? "e.g. October salary" : type === "transfer" ? "e.g. Move to savings" : "e.g. Weekly groceries"}
          autoComplete="off"
          aria-invalid={Boolean(errors.description)}
          {...register("description")}
        />
        <FieldError message={errors.description?.message} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={fieldId("merchant")}>
            {type === "income" ? "Payer" : type === "transfer" ? "Reference" : "Merchant / payee"}{" "}
            <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input id={fieldId("merchant")} placeholder={type === "income" ? "Who paid you" : "Who you paid"} autoComplete="off" {...register("merchant")} />
          <FieldError message={errors.merchant?.message} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={fieldId("account")}>{type === "transfer" ? "From account" : "Account"}</Label>
          <Controller
            control={control}
            name="accountId"
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={(next) => {
                  field.onChange(next);
                  if (needsTransferAmount) setValue("transferAmount", "");
                }}
              >
                <SelectTrigger id={fieldId("account")} className="w-full" aria-invalid={Boolean(errors.accountId)}>
                  <SelectValue placeholder="Choose an account" />
                </SelectTrigger>
                <SelectContent>
                  {selectableAccounts.map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.name}
                      {account.archived ? " (archived)" : ""} · {account.currency}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          <FieldError message={errors.accountId?.message} />
        </div>
      </div>

      {type === "transfer" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={fieldId("to-account")}>To account</Label>
            <Controller
              control={control}
              name="transferAccountId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id={fieldId("to-account")} className="w-full" aria-invalid={Boolean(errors.transferAccountId)}>
                    <SelectValue placeholder="Choose destination" />
                  </SelectTrigger>
                  <SelectContent>
                    {selectableAccounts
                      .filter((account) => account.id !== accountId && !account.archived)
                      .map((account) => (
                        <SelectItem key={account.id} value={account.id}>
                          {account.name} · {account.currency}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
            />
            <FieldError message={errors.transferAccountId?.message} />
          </div>
          {needsTransferAmount ? (
            <div className="space-y-1.5">
              <Label htmlFor={fieldId("transfer-amount")}>Amount received ({destinationAccount?.currency})</Label>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">
                  {formatters.symbol(destinationAccount?.currency ?? sourceCurrency)}
                </span>
                <Input
                  id={fieldId("transfer-amount")}
                  inputMode="decimal"
                  placeholder="0"
                  className="tabular pl-9"
                  aria-invalid={Boolean(errors.transferAmount)}
                  {...register("transferAmount")}
                />
              </div>
              <FieldError message={errors.transferAmount?.message} />
              <p className="text-xs text-muted-foreground">
                Cross-currency transfers use the amount you enter here for the destination account. No rate is fetched automatically.
              </p>
            </div>
          ) : (
            <div className="hidden sm:block" aria-hidden />
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={fieldId("category")}>Category</Label>
            {suggestion && categoryId === suggestion.categoryId ? (
              <button
                type="button"
                className="text-xs font-medium text-primary underline-offset-2 hover:underline"
                onClick={() => {
                  setCategoryTouched(true);
                  autoCategoryRef.current = null;
                  setValue("categoryId", "");
                }}
              >
                Clear suggestion
              </button>
            ) : null}
          </div>
          <Controller
            control={control}
            name="categoryId"
            render={({ field }) => (
              <Select
                value={field.value || "none"}
                onValueChange={(next) => {
                  setCategoryTouched(true);
                  autoCategoryRef.current = null;
                  field.onChange(next === "none" ? "" : next);
                }}
              >
                <SelectTrigger id={fieldId("category")} className="w-full">
                  <SelectValue placeholder="Uncategorized" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Uncategorized</SelectItem>
                  {directionCategories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          {suggestion && categoryId === suggestion.categoryId ? (
            <p className="flex items-start gap-1.5 rounded-lg bg-accent/60 px-2.5 py-2 text-xs leading-relaxed text-accent-foreground">
              <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>
                <span className="font-medium">Suggested category.</span> {suggestion.reason}. You can change it above.
              </span>
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Rules only suggest a category while you type. Choosing one yourself always takes priority.
            </p>
          )}
        </div>
      )}

      <details className="group rounded-lg border border-border open:bg-muted/30">
        <summary className="cursor-pointer list-none px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors select-none hover:text-foreground">
          Notes and tags <span className="text-xs font-normal group-open:hidden">(optional)</span>
        </summary>
        <div className="space-y-3 px-3 pt-1 pb-3">
          <div className="space-y-1.5">
            <Label htmlFor={fieldId("notes")}>Notes</Label>
            <Textarea id={fieldId("notes")} rows={2} placeholder="Anything worth remembering about this transaction" {...register("notes")} />
            <FieldError message={errors.notes?.message} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={fieldId("tags")}>Tags</Label>
            <Input id={fieldId("tags")} placeholder="work, reimbursable" {...register("tags")} />
            <p className="text-xs text-muted-foreground">Separate tags with commas. They are stored lowercase.</p>
            <FieldError message={errors.tags?.message} />
          </div>
        </div>
      </details>

      {duplicateWarning ? (
        <div role="alert" className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <p className="flex items-start gap-2 font-medium text-foreground">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            This looks like a duplicate
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            A {duplicateWarning.type} of{" "}
            <span className="tabular font-medium text-foreground">
              {formatters.formatMoney(duplicateWarning.amountMinor, duplicateWarning.currency)}
            </span>{" "}
            on {formatters.formatDate(duplicateWarning.date)} already exists on this account (“{duplicateWarning.description}”).
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setDuplicateWarning(null)}>
              Go back and edit
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={saveAgainWithDuplicate}>
              Save anyway
            </Button>
          </div>
        </div>
      ) : null}

      {formError ? (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {formError}
        </p>
      ) : null}

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
          {mode === "edit" ? "Save changes" : type === "transfer" ? "Record transfer" : "Add transaction"}
        </Button>
      </div>
    </form>
  );
}
