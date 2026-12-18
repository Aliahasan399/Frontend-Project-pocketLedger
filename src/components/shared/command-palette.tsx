"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CornerDownLeft,
  LayoutDashboard,
  Search,
  Settings,
  Target,
  Upload,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { NAV_ITEMS } from "@/constants/nav";
import { useAppData } from "@/hooks/use-app-data";
import { useUIStore } from "@/stores/ui-store";
import { normalizeSearch } from "@/lib/utils";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { CategoryLabel, Money } from "@/components/shared/atoms";

interface PaletteAction {
  id: string;
  label: string;
  keywords: string;
  icon: LucideIcon;
  shortcut?: string;
  run: () => void;
}

export function CommandPalette() {
  const router = useRouter();
  const data = useAppData();
  const open = useUIStore((state) => state.commandOpen);
  const setOpen = useUIStore((state) => state.setCommandOpen);
  const openTransactionDialog = useUIStore((state) => state.openTransactionDialog);
  const setQuickExpenseOpen = useUIStore((state) => state.setQuickExpenseOpen);
  const [query, setQuery] = useState("");

  const close = () => setOpen(false);
  const go = (href: string) => {
    close();
    router.push(href);
  };

  const actions: PaletteAction[] = [
    { id: "quick-expense", label: "Quick expense", keywords: "add spend purchase fast", icon: Zap, run: () => { close(); setQuickExpenseOpen(true); } },
    { id: "add-expense", label: "Add expense", keywords: "new transaction spend", icon: ArrowDownLeft, shortcut: "N", run: () => { close(); openTransactionDialog({ defaults: { type: "expense" } }); } },
    { id: "add-income", label: "Add income", keywords: "new transaction salary", icon: ArrowUpRight, run: () => { close(); openTransactionDialog({ defaults: { type: "income" } }); } },
    { id: "add-transfer", label: "Transfer money", keywords: "move accounts", icon: ArrowLeftRight, run: () => { close(); openTransactionDialog({ defaults: { type: "transfer" } }); } },
    { id: "import-csv", label: "Import CSV", keywords: "upload bank statement", icon: Upload, run: () => go("/app/transactions?import=1") },
    { id: "create-budget", label: "Create budget", keywords: "limit spending", icon: LayoutDashboard, run: () => go("/app/budgets?new=1") },
    { id: "create-goal", label: "Create savings goal", keywords: "target save", icon: Target, run: () => go("/app/goals?new=1") },
    { id: "open-settings", label: "Open settings", keywords: "preferences appearance data", icon: Settings, run: () => go("/app/settings") },
  ];

  const normalizedQuery = normalizeSearch(query);
  const queryTokens = normalizedQuery.split(/\s+/).filter(Boolean);

  const matches = (text: string) => queryTokens.every((token) => normalizeSearch(text).includes(token));

  const filteredActions = useMemo(() => actions.filter((action) => matches(`${action.label} ${action.keywords}`)), [normalizedQuery]); // eslint-disable-line react-hooks/exhaustive-deps
  const filteredPages = NAV_ITEMS.filter((item) => matches(`${item.label} ${item.description}`));

  const results = useMemo(() => {
    if (!data || queryTokens.length === 0) return null;
    const categoriesById = new Map(data.categories.map((category) => [category.id, category]));
    const accountsById = new Map(data.accounts.map((account) => [account.id, account]));
    const tokens = queryTokens;
    const hit = (text: string) => tokens.every((token) => normalizeSearch(text).includes(token));

    const transactions = data.transactions
      .filter((tx) => {
        if (hit(`${tx.description} ${tx.merchant}`)) return true;
        if (tx.notes && hit(tx.notes)) return true;
        if (tx.tags.some((tag) => hit(tag))) return true;
        const category = tx.categoryId ? categoriesById.get(tx.categoryId) : undefined;
        return category ? hit(category.name) : false;
      })
      .slice(0, 6);
    const accounts = data.accounts.filter((account) => hit(`${account.name} ${account.type} ${account.institution ?? ""}`)).slice(0, 3);
    const budgets = data.budgets.filter((budget) => hit(budget.name)).slice(0, 3);
    const recurring = data.recurringPayments.filter((rule) => hit(rule.name)).slice(0, 3);
    const goals = data.savingsGoals.filter((goal) => hit(goal.name)).slice(0, 3);
    const categories = data.categories.filter((category) => hit(category.name)).slice(0, 4);
    return { transactions, accounts, budgets, recurring, goals, categories, categoriesById, accountsById };
  }, [data, normalizedQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasResultRows = Boolean(
    results &&
      (results.transactions.length || results.accounts.length || results.budgets.length || results.recurring.length || results.goals.length || results.categories.length),
  );
  const nothingFound = normalizedQuery.length > 0 && filteredActions.length === 0 && filteredPages.length === 0 && !hasResultRows;

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
      title="Search PocketLedger"
      description="Search transactions, accounts, budgets, goals, and pages, or run a quick action."
      className="sm:max-w-xl"
    >
      <Command shouldFilter={false} loop>
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder="Search transactions, accounts, pages…"
          aria-label="Search transactions, accounts, pages, and actions"
        />
        <CommandList className="max-h-[min(420px,60dvh)] p-1">
          {nothingFound ? (
            <CommandEmpty>
              {data ? `No matches for “${query.trim()}”.` : "Still loading your local data…"}
            </CommandEmpty>
          ) : null}

          {results && hasResultRows ? (
            <>
              {results.transactions.length > 0 ? (
                <CommandGroup heading="Transactions">
                  {results.transactions.map((tx) => {
                    const category = tx.categoryId ? results.categoriesById.get(tx.categoryId) : undefined;
                    const account = results.accountsById.get(tx.accountId);
                    return (
                      <CommandItem
                        key={tx.id}
                        value={`txn ${tx.id}`}
                        onSelect={() => {
                          close();
                          openTransactionDialog({ transactionId: tx.id });
                        }}
                      >
                        <Search className="size-4 text-muted-foreground" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{tx.description}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {category?.name ?? "Uncategorized"} · {account?.name ?? "Unknown account"} · {tx.date}
                          </span>
                        </span>
                        <Money
                          amountMinor={tx.type === "income" || tx.type === "refund" ? tx.amountMinor : -tx.amountMinor}
                          currency={tx.currency}
                          signDisplay="exceptZero"
                          className="text-xs font-medium"
                        />
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              ) : null}

              {results.accounts.length > 0 ? (
                <CommandGroup heading="Accounts">
                  {results.accounts.map((account) => (
                    <CommandItem key={account.id} value={`acc ${account.id}`} onSelect={() => go(`/app/accounts?focus=${account.id}`)}>
                      <Search className="size-4 text-muted-foreground" aria-hidden />
                      <span className="flex-1 truncate">{account.name}</span>
                      <span className="text-xs text-muted-foreground">{account.currency}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}

              {results.budgets.length > 0 ? (
                <CommandGroup heading="Budgets">
                  {results.budgets.map((budget) => (
                    <CommandItem key={budget.id} value={`bud ${budget.id}`} onSelect={() => go(`/app/budgets?focus=${budget.id}`)}>
                      <LayoutDashboard className="size-4 text-muted-foreground" aria-hidden />
                      <span className="flex-1 truncate">{budget.name}</span>
                      <Money amountMinor={budget.amountMinor} currency={budget.currency} className="text-xs text-muted-foreground" />
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}

              {results.recurring.length > 0 ? (
                <CommandGroup heading="Recurring payments">
                  {results.recurring.map((rule) => (
                    <CommandItem key={rule.id} value={`rec ${rule.id}`} onSelect={() => go(`/app/recurring?focus=${rule.id}`)}>
                      <ArrowLeftRight className="size-4 text-muted-foreground" aria-hidden />
                      <span className="flex-1 truncate">{rule.name}</span>
                      <Money amountMinor={rule.amountMinor} currency={rule.currency} className="text-xs text-muted-foreground" />
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}

              {results.goals.length > 0 ? (
                <CommandGroup heading="Savings goals">
                  {results.goals.map((goal) => (
                    <CommandItem key={goal.id} value={`goal ${goal.id}`} onSelect={() => go(`/app/goals?focus=${goal.id}`)}>
                      <Target className="size-4 text-muted-foreground" aria-hidden />
                      <span className="flex-1 truncate">{goal.name}</span>
                      <span className="text-xs text-muted-foreground">{goal.currency}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}

              {results.categories.length > 0 ? (
                <CommandGroup heading="Categories">
                  {results.categories.map((category) => (
                    <CommandItem
                      key={category.id}
                      value={`cat ${category.id}`}
                      onSelect={() => go(`/app/settings?tab=categories&q=${encodeURIComponent(category.name)}`)}
                    >
                      <CategoryLabel name={category.name} color={category.color} icon={category.icon} />
                      <span className="ml-auto text-xs text-muted-foreground">{category.type}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
            </>
          ) : null}

          {filteredPages.length > 0 ? (
            <CommandGroup heading="Pages">
              {filteredPages.map((item) => {
                const Icon = item.icon;
                return (
                  <CommandItem key={item.href} value={`page ${item.href}`} onSelect={() => go(item.href)}>
                    <Icon className="size-4 text-muted-foreground" aria-hidden />
                    <span className="flex-1">{item.label}</span>
                    <span className="hidden truncate text-xs text-muted-foreground sm:inline">{item.description}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          ) : null}

          {filteredActions.length > 0 ? (
            <CommandGroup heading="Actions">
              {filteredActions.map((action) => {
                const Icon = action.icon;
                return (
                  <CommandItem key={action.id} value={`action ${action.id}`} onSelect={action.run}>
                    <Icon className="size-4 text-muted-foreground" aria-hidden />
                    <span className="flex-1">{action.label}</span>
                    {action.shortcut ? <CommandShortcut>{action.shortcut}</CommandShortcut> : null}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          ) : null}
        </CommandList>
        <div className="flex items-center justify-between gap-3 border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
          <span className="hidden sm:inline">Search covers every transaction, account, category, budget, bill, and goal on this device.</span>
          <span className="inline-flex items-center gap-1 sm:hidden">Tap a result to open it</span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <CornerDownLeft className="size-3" aria-hidden /> to open
          </span>
        </div>
      </Command>
    </CommandDialog>
  );
}
