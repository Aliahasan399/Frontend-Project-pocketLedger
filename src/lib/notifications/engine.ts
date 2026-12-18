import { parseISO } from "date-fns";
import type { AppData } from "@/lib/db/app-data";
import type { NotificationInput } from "@/lib/repositories/notifications";
import { createConversionContext } from "@/lib/calculations/currency";
import { calculateBudgetProgress } from "@/lib/calculations/budgets";
import { calculateGoalProgress } from "@/lib/calculations/goals";
import { classifyDueDate } from "@/lib/calculations/recurring";
import { formatMinor, toMajor } from "@/lib/formatting/money";
import { formatShortDate, toIsoDate } from "@/lib/formatting/date";

/**
 * Derives deterministic in-app notification drafts from current data:
 * budget warnings, exceeded limits, due bills, subscription renewals, and
 * goal-deadline reminders. Each draft carries a dedupeKey tied to the period
 * or due date, so the same alert is never created twice.
 */
export function buildGeneratedNotifications(data: AppData, now: Date = new Date()): NotificationInput[] {
  const drafts: NotificationInput[] = [];
  const prefs = data.preferences;
  const today = toIsoDate(now);
  const context = createConversionContext(data.exchangeRates, prefs.baseCurrency);
  const money = (minor: number) => formatMinor(minor, prefs.baseCurrency, { locale: prefs.locale, numberFormat: prefs.numberFormat });

  // Budget alerts
  if (prefs.notifications.budgetWarnings) {
    for (const budget of data.budgets) {
      const progress = calculateBudgetProgress(budget, data.transactions, now, context.convert);
      if (!progress.window || progress.status === "inactive" || progress.status === "on-track") continue;
      const limit = formatMinor(budget.amountMinor, budget.currency, { locale: prefs.locale, numberFormat: prefs.numberFormat });
      if (progress.status === "exceeded") {
        drafts.push({
          title: `${budget.name} is over budget`,
          description: `${money(progress.spentMinor)} spent of ${limit} for ${progress.window.label}. That is ${Math.abs(toMajor(progress.remainingMinor)).toLocaleString()} over the limit.`,
          type: "budget-exceeded",
          relatedHref: "/app/budgets",
          dedupeKey: `budget-exceeded:${budget.id}:${progress.window.key}`,
        });
      } else {
        const percent = progress.percentUsed === null ? 0 : Math.round(progress.percentUsed);
        drafts.push({
          title: `${budget.name} has used ${percent}% of its budget`,
          description: `${money(progress.spentMinor)} of ${limit} spent in ${progress.window.label}, crossing your ${budget.warningThreshold}% warning threshold.`,
          type: "budget-warning",
          relatedHref: "/app/budgets",
          dedupeKey: `budget-warning:${budget.id}:${progress.window.key}`,
        });
      }
    }
  }

  // Upcoming bills and subscription renewals
  for (const rule of data.recurringPayments) {
    if (rule.status !== "active") continue;
    const { daysUntil } = classifyDueDate(rule.nextDueDate, today, rule.reminderDaysBefore);
    if (daysUntil > rule.reminderDaysBefore) continue;
    if (rule.endDate && rule.nextDueDate > rule.endDate) continue;
    const isSubscription = rule.categoryId === "cat-subscriptions";
    if (isSubscription && !prefs.notifications.subscriptionReminders) continue;
    if (!isSubscription && !prefs.notifications.upcomingBills) continue;

    const amount = formatMinor(rule.amountMinor, rule.currency, { locale: prefs.locale, numberFormat: prefs.numberFormat });
    const when =
      daysUntil < 0
        ? `was due ${formatShortDate(rule.nextDueDate)} (${Math.abs(daysUntil)} ${Math.abs(daysUntil) === 1 ? "day" : "days"} overdue)`
        : daysUntil === 0
          ? "is due today"
          : `is due ${formatShortDate(rule.nextDueDate)} (in ${daysUntil} ${daysUntil === 1 ? "day" : "days"})`;
    drafts.push({
      title: isSubscription ? `Subscription renewal: ${rule.name}` : `${rule.type === "income" ? "Expected income" : "Bill"}: ${rule.name}`,
      description: `${rule.name} (${amount}) ${when}.`,
      type: isSubscription ? "subscription" : "bill-due",
      relatedHref: "/app/recurring",
      dedupeKey: `recurring:${rule.id}:${rule.nextDueDate}`,
    });
  }

  // Savings goal deadline reminders
  if (prefs.notifications.savingsReminders) {
    for (const goal of data.savingsGoals) {
      if (goal.status !== "active" || !goal.targetDate) continue;
      const progress = calculateGoalProgress(goal, data.savingsContributions, now);
      if (progress.isComplete) continue;
      const daysLeft = Math.round((parseISO(goal.targetDate).getTime() - parseISO(today).getTime()) / 86_400_000);
      if (daysLeft < 0 || daysLeft > 30) continue;
      drafts.push({
        title: `Savings goal deadline soon: ${goal.name}`,
        description:
          progress.remainingMinor > 0
            ? `${money(progress.remainingMinor)} still to go with ${daysLeft} ${daysLeft === 1 ? "day" : "days"} until the target date.`
            : `${daysLeft} days until the target date for ${goal.name}.`,
        type: "info",
        relatedHref: "/app/goals",
        dedupeKey: `goal-deadline:${goal.id}:${goal.targetDate}`,
      });
    }
  }

  return drafts;
}
