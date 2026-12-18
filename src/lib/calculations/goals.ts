import { addMonths, differenceInCalendarDays, isValid, parseISO } from "date-fns";
import type { GoalStatus, SavingsContribution, SavingsGoal } from "@/types/domain";
import { toIsoDate } from "@/lib/formatting/date";

export interface GoalProgress {
  goal: SavingsGoal;
  savedMinor: number;
  targetMinor: number;
  remainingMinor: number;
  /** Raw saved ÷ target × 100 (can exceed 100 for over-funded goals). */
  progressPercent: number;
  /** Clamped 0–100 for progress bars. */
  barPercent: number;
  contributionCount: number;
  lastContributionDate: string | null;
  monthsRemaining: number | null;
  /** remaining ÷ months until target date; null when no valid future target date. */
  requiredMonthlyMinor: number | null;
  /** Projection from the planned monthly contribution; null when not set. */
  estimatedCompletionDate: string | null;
  isComplete: boolean;
  isTargetOverdue: boolean;
  effectiveStatus: GoalStatus;
}

/**
 * Goal math driven purely by the contribution ledger. `currentAmount` is never
 * stored separately, so deleting a contribution always keeps progress honest.
 */
export function calculateGoalProgress(
  goal: SavingsGoal,
  contributions: SavingsContribution[],
  now: Date = new Date(),
): GoalProgress {
  const matching = contributions.filter((entry) => entry.goalId === goal.id);
  const savedMinor = matching.reduce((sum, entry) => sum + entry.amountMinor, 0);
  const targetMinor = Math.max(0, goal.targetAmountMinor);
  const remainingMinor = Math.max(0, targetMinor - savedMinor);
  const progressPercent = targetMinor > 0 ? (savedMinor / targetMinor) * 100 : savedMinor > 0 ? 100 : 0;
  const barPercent = Math.min(100, Math.max(0, progressPercent));
  const lastContributionDate =
    matching.length > 0 ? matching.reduce((latest, entry) => (entry.date > latest ? entry.date : latest), matching[0].date) : null;

  let monthsRemaining: number | null = null;
  let requiredMonthlyMinor: number | null = null;
  let isTargetOverdue = false;

  if (goal.targetDate && isValid(parseISO(goal.targetDate))) {
    const daysLeft = differenceInCalendarDays(parseISO(goal.targetDate), now);
    if (daysLeft < 0 && remainingMinor > 0) {
      isTargetOverdue = true;
    } else if (daysLeft >= 0) {
      monthsRemaining = Math.max(daysLeft / 30.4375, 1 / 30.4375);
      if (remainingMinor > 0) {
        requiredMonthlyMinor = Math.ceil(remainingMinor / monthsRemaining);
      } else {
        requiredMonthlyMinor = 0;
      }
    }
  }

  const monthly = goal.monthlyContributionMinor ?? 0;
  let estimatedCompletionDate: string | null = null;
  if (remainingMinor <= 0) {
    estimatedCompletionDate = toIsoDate(now);
  } else if (monthly > 0) {
    const monthsNeeded = Math.ceil(remainingMinor / monthly);
    estimatedCompletionDate = toIsoDate(addMonths(now, monthsNeeded));
  }

  const isComplete = targetMinor > 0 && savedMinor >= targetMinor;
  const effectiveStatus: GoalStatus = isComplete ? "completed" : goal.status;

  return {
    goal,
    savedMinor,
    targetMinor,
    remainingMinor,
    progressPercent,
    barPercent,
    contributionCount: matching.length,
    lastContributionDate,
    monthsRemaining,
    requiredMonthlyMinor,
    estimatedCompletionDate,
    isComplete,
    isTargetOverdue,
    effectiveStatus,
  };
}

/** Total saved across active goals, grouped by currency. */
export function summarizeGoals(goals: SavingsGoal[], contributions: SavingsContribution[], now: Date = new Date()) {
  const rows = goals.filter((goal) => goal.status !== "archived").map((goal) => calculateGoalProgress(goal, contributions, now));
  const totalTarget = rows.reduce((sum, row) => sum + row.targetMinor, 0);
  const totalSaved = rows.reduce((sum, row) => sum + row.savedMinor, 0);
  return {
    rows,
    totalTarget,
    totalSaved,
    overallPercent: totalTarget > 0 ? (totalSaved / totalTarget) * 100 : 0,
    completedCount: rows.filter((row) => row.isComplete).length,
  };
}
