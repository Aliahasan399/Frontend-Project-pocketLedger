"use client";

import { useId, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  Building2,
  Check,
  ChevronRight,
  Landmark,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  ReceiptText,
  ShieldAlert,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/hooks/use-app-data";
import { useFormatters } from "@/hooks/use-format";
import { useClearNewParam } from "@/hooks/use-clear-new-param";
import { useUIStore } from "@/stores/ui-store";
import { createConversionContext } from "@/lib/calculations/currency";
import { calculateAccountActivity, calculateTotalBalance, withAccountBalances, type AccountWithBalance } from "@/lib/calculations/accounts";
import { ACCOUNT_PALETTE } from "@/constants/categories";
import { ACCOUNT_TYPE_ICONS, ACCOUNT_TYPE_LABELS, ICON_KEYS } from "@/lib/icons";
import { CURRENCIES } from "@/types/domain";
import { errorMessage, isDomainError } from "@/lib/errors";
import { parseAmountInput } from "@/lib/formatting/money";
import { todayIso } from "@/lib/formatting/date";
import {
  createAccount,
  deleteAccount,
  setAccountArchived,
  updateAccount,
  type AccountInput,
} from "@/lib/repositories/accounts";
import { addNotification } from "@/lib/repositories/notifications";
import { BANK_PROVIDERS, DEMO_INSTITUTIONS, connectDemoInstitution } from "@/lib/integrations/bank-provider";
import type { Account, AccountType, CurrencyCode, Transaction } from "@/types/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  ColorSwatchPicker,
  ConfirmDialog,
  EmptyState,
  FieldError,
  IconGlyph,
  IconPicker,
  Money,
  PageHeader,
  StatusPill,
} from "@/components/shared/atoms";

export function AccountsView() {
  const searchParams = useSearchParams();
  const key = searchParams.toString();
  return (
    <AccountsViewInner
      key={key}
      initialNew={searchParams.get("new") === "1"}
      initialFocus={searchParams.get("focus")}
    />
  );
}

function minorToInput(minor: number): string {
  if (minor === 0) return "";
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  return `${sign}${abs % 100 === 0 ? abs / 100 : (abs / 100).toFixed(2)}`;
}

function AccountsViewInner({ initialNew, initialFocus }: { initialNew: boolean; initialFocus: string | null }) {
  const data = useAppData();
  const formatters = useFormatters();
  const router = useRouter();
  const openTransactionDialog = useUIStore((state) => state.openTransactionDialog);

  const [editingAccountId, setEditingAccountId] = useState<string | null>(initialNew ? "" : null);
  const [detailId, setDetailId] = useState<string | null>(initialFocus);
  const [deleteTarget, setDeleteTarget] = useState<Account | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const clearNewParam = useClearNewParam();

  const context = useMemo(
    () => createConversionContext(data?.exchangeRates ?? [], data?.preferences.baseCurrency ?? "BDT"),
    [data],
  );

  const derived = useMemo(() => {
    if (!data) return null;
    const rows = withAccountBalances(data.accounts, data.transactions);
    const active = rows.filter((row) => !row.account.archived);
    const archived = rows.filter((row) => row.account.archived);
    const total = calculateTotalBalance(data.accounts, data.transactions, context);
    return { rows, active, archived, total };
  }, [data, context]);

  if (!data || !derived) return null;

  const base = data.preferences.baseCurrency;
  const { active, archived, total, rows } = derived;
  const editingAccount = editingAccountId ? (rows.find((row) => row.account.id === editingAccountId)?.account ?? null) : null;
  const detailRow = detailId ? rows.find((row) => row.account.id === detailId) : undefined;

  const toggleArchive = async (account: Account) => {
    try {
      await setAccountArchived(account.id, !account.archived);
      toast.success(account.archived ? "Account restored" : "Account archived", {
        description: account.archived
          ? `${account.name} is active again and counts toward your total balance.`
          : `${account.name} keeps its history but is excluded from total balance and pickers.`,
      });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    try {
      await deleteAccount(target.id);
      toast.success(`${target.name} deleted`, { description: "It had no transactions, so nothing else changed." });
      setDeleteTarget(null);
    } catch (error) {
      toast.error(errorMessage(error));
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Accounts"
        description="Cash, bank accounts, cards, and wallets in one place. Balances come from opening balances plus every recorded transaction — transfers never count as income or spending."
      >
        <Button variant="outline" onClick={() => setConnectOpen(true)}>
          <Building2 className="size-4" aria-hidden />
          Connect demo bank
        </Button>
        <Button onClick={() => setEditingAccountId("")}>
          <Plus className="size-4" aria-hidden />
          Add account
        </Button>
      </PageHeader>

      {/* Net position */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card className="gap-0 bg-primary py-0 text-primary-foreground ring-primary sm:col-span-2 xl:col-span-1">
          <div className="space-y-1.5 p-5">
            <p className="text-xs font-medium tracking-wide text-primary-foreground/70 uppercase">Net position · {base}</p>
            <p className="tabular text-[28px] leading-tight font-semibold tracking-tight">
              {formatters.formatMoney(total.totalMinor, base)}
            </p>
            <p className="text-xs leading-relaxed text-primary-foreground/75">
              {active.length} active {active.length === 1 ? "account" : "accounts"}
              {total.converted ? " · includes foreign currency converted at your manual rates" : ""}
              {total.unconverted.length > 0 ? " · some currencies are shown separately below" : ""}
            </p>
          </div>
        </Card>

        <Card className="gap-0 py-0">
          <div className="space-y-2.5 p-5">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Balances by currency</p>
            {total.byCurrency.length === 0 ? (
              <p className="text-sm text-muted-foreground">No accounts yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {total.byCurrency.map((row) => {
                  const separate = total.unconverted.some((item) => item.currency === row.currency);
                  return (
                    <li key={row.currency} className="flex items-center justify-between gap-2 text-sm">
                      <span className="inline-flex items-center gap-2">
                        <span className="flex size-6 items-center justify-center rounded-md bg-muted text-[10px] font-semibold text-muted-foreground">
                          {row.currency.slice(0, 1)}
                        </span>
                        <span className="font-medium">{row.currency}</span>
                        {separate ? <StatusPill tone="warning">Kept separate</StatusPill> : null}
                      </span>
                      <span className="tabular font-medium">{formatters.formatMoney(row.totalMinor, row.currency)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
            {total.unconverted.length > 0 ? (
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Foreign balances are never added at face value. Set a manual rate in{" "}
                <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => router.push("/app/settings?tab=regional")}>
                  Settings → Regional
                </button>{" "}
                to include them.
              </p>
            ) : null}
          </div>
        </Card>

        <Card className="gap-0 py-0">
          <div className="space-y-2.5 p-5">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">How balances are calculated</p>
            <p className="text-sm leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">Opening balance</span> + income + refunds + transfers in − expenses − transfers out.
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Transactions are stored as integer minor units, so balances never drift from floating-point rounding. Transfers
              between your accounts move money without changing your net position.
            </p>
          </div>
        </Card>
      </div>

      {/* Active accounts */}
      {active.length === 0 ? (
        <Card className="py-2">
          <CardContent className="pt-6">
            <EmptyState
              icon={Wallet}
              title="No active accounts"
              description="Add a cash wallet, bank account, card, or digital wallet to start tracking. You can also add simulated institutions to explore the experience."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => setEditingAccountId("")}>
                    <Plus className="size-4" aria-hidden />
                    Add account
                  </Button>
                  <Button variant="outline" onClick={() => setConnectOpen(true)}>
                    <Building2 className="size-4" aria-hidden />
                    Connect demo bank
                  </Button>
                </div>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {active.map((row) => (
            <AccountCard
              key={row.account.id}
              row={row}
              base={base}
              converted={
                row.account.currency === base
                  ? null
                  : context.toBase(row.balanceMinor, row.account.currency)
              }
              onActivity={() => setDetailId(row.account.id)}
              onEdit={() => setEditingAccountId(row.account.id)}
              onArchive={() => void toggleArchive(row.account)}
              onDelete={() => setDeleteTarget(row.account)}
              onAddTransaction={() => openTransactionDialog({ defaults: { accountId: row.account.id, currency: row.account.currency } })}
            />
          ))}
        </div>
      )}

      {archived.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">Archived accounts ({archived.length})</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {archived.map((row) => (
              <AccountCard
                key={row.account.id}
                row={row}
                base={base}
                converted={row.account.currency === base ? null : context.toBase(row.balanceMinor, row.account.currency)}
                onActivity={() => setDetailId(row.account.id)}
                onEdit={() => setEditingAccountId(row.account.id)}
                onArchive={() => void toggleArchive(row.account)}
                onDelete={() => setDeleteTarget(row.account)}
                onAddTransaction={() => openTransactionDialog({ defaults: { accountId: row.account.id, currency: row.account.currency } })}
              />
            ))}
          </div>
        </section>
      ) : null}

      <AccountFormDialog
        key={editingAccountId === null ? "closed" : `${editingAccountId || "new"}-dialog`}
        open={editingAccountId !== null}
        account={editingAccount}
        defaultCurrency={base}
        transactionCount={editingAccount ? rows.find((row) => row.account.id === editingAccount.id)?.transactionCount ?? 0 : 0}
        onClose={() => {
          setEditingAccountId(null);
          clearNewParam();
        }}
      />

      <AccountDetailSheet
        account={detailRow?.account ?? null}
        balanceMinor={detailRow?.balanceMinor ?? 0}
        transactions={data.transactions}
        onClose={() => setDetailId(null)}
        onEdit={(account) => {
          setDetailId(null);
          setEditingAccountId(account.id);
        }}
        onAddTransaction={(account) => openTransactionDialog({ defaults: { accountId: account.id, currency: account.currency } })}
      />

      <ConnectDemoBankDialog open={connectOpen} onOpenChange={setConnectOpen} />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Delete “${deleteTarget?.name ?? "account"}”?`}
        description="Accounts with transactions or recurring payments cannot be deleted — you will be asked to archive them instead. Deleting an empty account cannot be undone."
        confirmLabel="Delete account"
        destructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}

function AccountCard({
  row,
  base,
  converted,
  onActivity,
  onEdit,
  onArchive,
  onDelete,
  onAddTransaction,
}: {
  row: AccountWithBalance;
  base: CurrencyCode;
  converted: number | null;
  onActivity: () => void;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
  onAddTransaction: () => void;
}) {
  const formatters = useFormatters();
  const { account, balanceMinor } = row;
  const isForeign = account.currency !== base;

  return (
    <Card className={cn("gap-0 py-0 transition-shadow hover:shadow-sm", account.archived && "opacity-70")}>
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex size-10 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: `color-mix(in srgb, ${account.color} 16%, transparent)`, color: account.color }}
            >
              <IconGlyph icon={account.icon} className="size-[18px]" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{account.name}</p>
              <p className="truncate text-xs text-muted-foreground">
                {ACCOUNT_TYPE_LABELS[account.type] ?? account.type}
                {account.institution ? ` · ${account.institution}` : ""}
              </p>
            </div>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${account.name}`}>
                <MoreHorizontal className="size-4" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={onActivity}>
                <ReceiptText className="size-4" aria-hidden />
                View activity
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil className="size-4" aria-hidden />
                Edit account
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onAddTransaction}>
                <Plus className="size-4" aria-hidden />
                Add transaction
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onArchive}>
                {account.archived ? <ArchiveRestore className="size-4" aria-hidden /> : <Archive className="size-4" aria-hidden />}
                {account.archived ? "Unarchive" : "Archive"}
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <Trash2 className="size-4" aria-hidden />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="space-y-1">
          <p className={cn("tabular text-[26px] leading-tight font-semibold tracking-tight", balanceMinor < 0 && "text-destructive")}>
            {formatters.formatMoney(balanceMinor, account.currency)}
          </p>
          {isForeign ? (
            <p className="text-xs text-muted-foreground">
              {converted === null
                ? `Shown separately — no manual rate for ${account.currency} → ${base}.`
                : `≈ ${formatters.formatMoney(converted, base)} at your manual rate`}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">Opening balance {formatters.formatMoney(account.openingBalanceMinor, account.currency)}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-medium">{account.currency}</Badge>
          {account.isDemo ? <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-medium">Demo</Badge> : null}
          {account.archived ? <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">Archived</Badge> : null}
          <span className="ml-auto text-[11px] text-muted-foreground">
            {row.transactionCount} {row.transactionCount === 1 ? "transaction" : "transactions"}
          </span>
        </div>

        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" className="flex-1" onClick={onActivity}>
            Activity
            <ChevronRight className="size-3.5" aria-hidden />
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onEdit}>
            <Pencil className="size-3.5" aria-hidden />
            Edit
          </Button>
        </div>
      </div>
    </Card>
  );
}

function AccountFormDialog({
  open,
  account,
  defaultCurrency,
  transactionCount,
  onClose,
}: {
  open: boolean;
  account: Account | null;
  defaultCurrency: CurrencyCode;
  transactionCount: number;
  onClose: () => void;
}) {
  const formatters = useFormatters();
  const idPrefix = useId();
  const isEdit = Boolean(account);

  const [name, setName] = useState(account?.name ?? "");
  const [type, setType] = useState<AccountType>(account?.type ?? "bank");
  const [currency, setCurrency] = useState<CurrencyCode>(account?.currency ?? defaultCurrency);
  const [opening, setOpening] = useState(minorToInput(account?.openingBalanceMinor ?? 0));
  const [institution, setInstitution] = useState(account?.institution ?? "");
  const [color, setColor] = useState(account?.color ?? ACCOUNT_PALETTE[0]);
  const [icon, setIcon] = useState(account?.icon ?? ACCOUNT_TYPE_ICONS.bank);
  const [errors, setErrors] = useState<{ name?: string; opening?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setErrors({});
    const nextErrors: typeof errors = {};
    if (!name.trim()) nextErrors.name = "Give the account a name";
    const openingMinor = opening.trim() === "" ? 0 : parseAmountInput(opening);
    if (openingMinor === null) nextErrors.opening = "Enter a valid opening balance (negative is allowed, e.g. for a card)";
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setSaving(true);
    try {
      const input: AccountInput = {
        name: name.trim(),
        type,
        currency,
        openingBalanceMinor: openingMinor ?? 0,
        color,
        icon,
        institution: institution.trim() || undefined,
      };
      if (isEdit && account) {
        await updateAccount(account.id, input);
        toast.success("Account updated");
      } else {
        await createAccount(input);
        toast.success("Account added", { description: `${input.name} · ${formatters.formatMoney(input.openingBalanceMinor, currency)} opening balance` });
      }
      onClose();
    } catch (error) {
      setErrors({ form: errorMessage(error) });
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const currencyLocked = isEdit && transactionCount > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto p-5 sm:max-w-lg sm:p-6">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-lg">{isEdit ? "Edit account" : "Add account"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Update how this account appears and its opening balance."
              : "Add any place your money lives — cash, bank, card, or mobile wallet."}
          </DialogDescription>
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
            <Label htmlFor={`${idPrefix}-name`}>Account name</Label>
            <Input
              id={`${idPrefix}-name`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. City Bank Checking"
              aria-invalid={Boolean(errors.name)}
              autoComplete="off"
            />
            <FieldError message={errors.name} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-type`}>Account type</Label>
              <Select
                value={type}
                onValueChange={(value) => {
                  const next = value as AccountType;
                  setType(next);
                  if (!isEdit) setIcon(ACCOUNT_TYPE_ICONS[next] ?? "wallet");
                }}
              >
                <SelectTrigger id={`${idPrefix}-type`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {ACCOUNT_TYPE_LABELS[key]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-currency`}>Currency</Label>
              <Select value={currency} onValueChange={(value) => setCurrency(value as CurrencyCode)} disabled={currencyLocked}>
                <SelectTrigger id={`${idPrefix}-currency`} className="w-full">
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
              <p className="text-[11px] text-muted-foreground">
                {currencyLocked ? "Transactions exist, so the currency is fixed." : "All transactions on this account use this currency."}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-opening`}>Opening balance ({currency})</Label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">{formatters.symbol(currency)}</span>
              <Input
                id={`${idPrefix}-opening`}
                inputMode="decimal"
                className="tabular pl-9"
                value={opening}
                onChange={(event) => setOpening(event.target.value)}
                placeholder="0"
                aria-invalid={Boolean(errors.opening)}
                autoComplete="off"
              />
            </div>
            <p className="text-[11px] text-muted-foreground">The balance before any recorded transaction. Use a negative number for money owed on a credit card.</p>
            <FieldError message={errors.opening} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-institution`}>
              Institution <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id={`${idPrefix}-institution`}
              value={institution}
              onChange={(event) => setInstitution(event.target.value)}
              placeholder="e.g. Demo Bank"
              autoComplete="off"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Colour</p>
              <ColorSwatchPicker value={color} onChange={setColor} colors={ACCOUNT_PALETTE} />
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Icon</p>
              <IconPicker value={icon} onChange={setIcon} icons={ICON_KEYS} />
            </div>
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
              {isEdit ? "Save changes" : "Add account"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AccountDetailSheet({
  account,
  balanceMinor,
  transactions,
  onClose,
  onEdit,
  onAddTransaction,
}: {
  account: Account | null;
  balanceMinor: number;
  transactions: Transaction[];
  onClose: () => void;
  onEdit: (account: Account) => void;
  onAddTransaction: (account: Account) => void;
}) {
  const data = useAppData();
  const formatters = useFormatters();
  const categoriesById = useMemo(() => new Map((data?.categories ?? []).map((category) => [category.id, category])), [data]);

  const activity = useMemo(() => {
    if (!account) return { inflowMinor: 0, outflowMinor: 0, netMinor: 0 };
    const end = todayIso();
    return calculateAccountActivity(account, transactions, {
      start: new Date(new Date(end).getTime() - 29 * 86_400_000).toISOString().slice(0, 10),
      end,
    });
  }, [account, transactions]);

  const rows = useMemo(() => {
    if (!account) return [];
    return transactions
      .filter((tx) => tx.accountId === account.id || tx.transferAccountId === account.id)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 20);
  }, [account, transactions]);

  return (
    <Sheet
      open={account !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        {account ? (
          <>
            <SheetHeader className="border-b border-border px-5 py-4">
              <div className="flex items-center gap-3 pr-8">
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-xl"
                  style={{ backgroundColor: `color-mix(in srgb, ${account.color} 16%, transparent)`, color: account.color }}
                >
                  <IconGlyph icon={account.icon} className="size-5" />
                </span>
                <div className="min-w-0">
                  <SheetTitle className="truncate text-base">{account.name}</SheetTitle>
                  <SheetDescription className="truncate text-xs">
                    {ACCOUNT_TYPE_LABELS[account.type]} · {account.currency}
                    {account.isDemo ? " · simulated demo account" : ""}
                  </SheetDescription>
                </div>
              </div>
              <div className="pt-2">
                <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Current balance</p>
                <p className={cn("tabular text-2xl font-semibold tracking-tight", balanceMinor < 0 && "text-destructive")}>
                  {formatters.formatMoney(balanceMinor, account.currency)}
                </p>
              </div>
            </SheetHeader>

            <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4">
              <div className="mb-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-border px-2 py-2">
                  <p className="text-[10.5px] text-muted-foreground uppercase">In · 30d</p>
                  <p className="tabular text-sm font-medium text-success">{formatters.formatMoney(activity.inflowMinor, account.currency)}</p>
                </div>
                <div className="rounded-lg border border-border px-2 py-2">
                  <p className="text-[10.5px] text-muted-foreground uppercase">Out · 30d</p>
                  <p className="tabular text-sm font-medium">{formatters.formatMoney(activity.outflowMinor, account.currency)}</p>
                </div>
                <div className="rounded-lg border border-border px-2 py-2">
                  <p className="text-[10.5px] text-muted-foreground uppercase">Net · 30d</p>
                  <p className="tabular text-sm font-medium">{formatters.formatMoney(activity.netMinor, account.currency, { signDisplay: "exceptZero" })}</p>
                </div>
              </div>

              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-medium">Recent activity</p>
                <span className="text-[11px] text-muted-foreground">Latest 20 of {rows.length === 20 ? "many" : rows.length}</span>
              </div>

              {rows.length === 0 ? (
                <EmptyState
                  icon={ReceiptText}
                  title="No activity yet"
                  description="Transactions on this account will appear here as soon as you add or import them."
                />
              ) : (
                <ul className="divide-y divide-border/70">
                  {rows.map((tx) => {
                    const category = tx.categoryId ? categoriesById.get(tx.categoryId) : undefined;
                    const isTransferIn = tx.type === "transfer" && tx.transferAccountId === account.id;
                    const delta =
                      tx.type === "transfer"
                        ? isTransferIn
                          ? (tx.transferAmountMinor ?? tx.amountMinor)
                          : -tx.amountMinor
                        : tx.type === "income" || tx.type === "refund"
                          ? tx.amountMinor
                          : -tx.amountMinor;
                    return (
                      <li key={tx.id} className="flex items-center gap-3 py-2.5">
                        <span
                          className="flex size-8 shrink-0 items-center justify-center rounded-lg"
                          style={{
                            backgroundColor: `color-mix(in srgb, ${category?.color ?? "#5C6B7A"} 16%, transparent)`,
                            color: category?.color ?? "#5C6B7A",
                          }}
                        >
                          <IconGlyph icon={category?.icon ?? (tx.type === "transfer" ? "repeat" : "circle-ellipsis")} className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{tx.description}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {category?.name ?? (tx.type === "transfer" ? "Transfer" : "Uncategorized")} · {formatters.formatDate(tx.date)}
                          </p>
                        </div>
                        <Money
                          amountMinor={delta}
                          currency={tx.currency}
                          signDisplay="exceptZero"
                          className={cn("text-sm font-semibold", delta > 0 ? "text-success" : "text-foreground")}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="flex flex-wrap gap-2 border-t border-border px-5 py-3">
              <Button type="button" size="sm" onClick={() => onAddTransaction(account)}>
                <Plus className="size-3.5" aria-hidden />
                Add transaction
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => onEdit(account)}>
                <Pencil className="size-3.5" aria-hidden />
                Edit account
              </Button>
              <Button type="button" size="sm" variant="ghost" className="ml-auto" onClick={onClose}>
                Close
              </Button>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function ConnectDemoBankDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const demoProvider = BANK_PROVIDERS.find((provider) => provider.kind === "demo");
  const plaidProvider = BANK_PROVIDERS.find((provider) => provider.kind === "plaid");

  const connect = async (institutionId: string) => {
    const institution = DEMO_INSTITUTIONS.find((item) => item.id === institutionId);
    if (!institution) return;
    setBusyId(institutionId);
    setError(null);
    try {
      const { account, addedTransactions } = await connectDemoInstitution(institutionId);
      await addNotification({
        title: "Demo accounts added (simulated)",
        description: `${account.name} with ${addedTransactions} sample transactions was added from ${institution.name}. This was a simulated connection — no real bank was contacted.`,
        type: "info",
        relatedHref: "/app/accounts",
      });
      toast.success("Demo account added", {
        description: `${institution.name} added ${addedTransactions} sample transactions. This is simulated data — no real bank was contacted.`,
      });
      onOpenChange(false);
    } catch (err) {
      setError(isDomainError(err) ? err.message : errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto p-5 sm:max-w-2xl sm:p-6">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-lg">Connect a demo bank</DialogTitle>
          <DialogDescription>{demoProvider?.notice}</DialogDescription>
        </DialogHeader>

        <div className="mb-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2.5 text-xs leading-relaxed">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <span>
            <span className="font-medium text-foreground">Simulated connection.</span> PocketLedger does not ask for bank credentials,
            does not open a bank login, and makes no network request here. Accounts are added with a “Demo” badge so they are never
            mistaken for real banking data.
          </span>
        </div>

        <ul className="space-y-2.5">
          {DEMO_INSTITUTIONS.map((institution) => (
            <li key={institution.id} className="flex flex-col gap-3 rounded-xl border border-border p-3.5 sm:flex-row sm:items-center">
              <span
                className="flex size-10 shrink-0 items-center justify-center rounded-xl"
                style={{ backgroundColor: `color-mix(in srgb, ${institution.color} 16%, transparent)`, color: institution.color }}
              >
                <IconGlyph icon={institution.icon} className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">{institution.name}</p>
                  <StatusPill tone="info">{institution.badge}</StatusPill>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{institution.description}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Adds: {institution.account.name} · {institution.account.currency} · {institution.activity.length} sample transactions
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                className="shrink-0"
                disabled={busyId !== null}
                onClick={() => void connect(institution.id)}
              >
                {busyId === institution.id ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Check className="size-3.5" aria-hidden />}
                Add demo account
              </Button>
            </li>
          ))}
        </ul>

        {error ? (
          <p role="alert" className="mt-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <div className="mt-5 rounded-xl border border-dashed border-border bg-muted/30 p-3.5 text-xs leading-relaxed text-muted-foreground">
          <p className="mb-1 flex items-center gap-1.5 font-medium text-foreground">
            <Landmark className="size-3.5" aria-hidden />
            {plaidProvider?.label}
          </p>
          <p>{plaidProvider?.notice}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
