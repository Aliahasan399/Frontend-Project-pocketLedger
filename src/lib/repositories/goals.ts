import { getDb } from "@/lib/db/database";
import { notificationSchema, savingsContributionSchema, savingsGoalSchema } from "@/lib/db/schemas";
import { DomainError } from "@/lib/errors";
import { newId, nowIso } from "@/lib/utils";
import type { CurrencyCode, SavingsContribution, SavingsGoal } from "@/types/domain";
import { assertValid } from "@/lib/repositories/validation";

export interface GoalInput {
  name: string;
  targetAmountMinor: number;
  currency: CurrencyCode;
  targetDate?: string | null;
  monthlyContributionMinor?: number | null;
  icon: string;
  color: string;
  notes: string;
  status?: SavingsGoal["status"];
}

export async function createGoal(input: GoalInput): Promise<SavingsGoal> {
  const db = getDb();
  const timestamp = nowIso();
  const goal = assertValid(savingsGoalSchema, {
    id: newId("goal"),
    name: input.name,
    targetAmountMinor: input.targetAmountMinor,
    currency: input.currency,
    targetDate: input.targetDate ?? null,
    monthlyContributionMinor: input.monthlyContributionMinor ?? null,
    icon: input.icon,
    color: input.color,
    notes: input.notes,
    status: input.status ?? "active",
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  await db.savingsGoals.add(goal);
  return goal;
}

export async function updateGoal(id: string, input: Partial<GoalInput>): Promise<SavingsGoal> {
  const db = getDb();
  const current = await db.savingsGoals.get(id);
  if (!current) throw new DomainError("NOT_FOUND", "That savings goal no longer exists.");
  if (input.currency && input.currency !== current.currency) {
    const hasContributions = await db.savingsContributions.where("goalId").equals(id).count();
    if (hasContributions > 0) {
      throw new DomainError("INVALID_STATE", "You can only change the currency of a goal that has no contributions yet.");
    }
  }
  const next = assertValid(savingsGoalSchema, {
    ...current,
    ...input,
    id,
    createdAt: current.createdAt,
    updatedAt: nowIso(),
  });
  await db.savingsGoals.put(next);
  return next;
}

export async function deleteGoal(id: string): Promise<void> {
  const db = getDb();
  await db.transaction("rw", db.savingsGoals, db.savingsContributions, async () => {
    await db.savingsContributions.where("goalId").equals(id).delete();
    await db.savingsGoals.delete(id);
  });
}

export interface ContributionInput {
  amountMinor: number;
  date: string;
  notes?: string;
}

/**
 * Adds a contribution ledger entry. When the goal reaches its target the repo
 * flips the status to completed and records a once-only milestone notification.
 */
export async function addContribution(goalId: string, input: ContributionInput): Promise<SavingsContribution> {
  const db = getDb();
  const timestamp = nowIso();
  return db.transaction("rw", db.savingsGoals, db.savingsContributions, db.notifications, async () => {
    const goal = await db.savingsGoals.get(goalId);
    if (!goal) throw new DomainError("NOT_FOUND", "That savings goal no longer exists.");
    if (goal.status === "archived") {
      throw new DomainError("INVALID_STATE", "Archived goals cannot receive contributions. Reactivate the goal first.");
    }
    const contribution = assertValid(savingsContributionSchema, {
      id: newId("contrib"),
      goalId,
      amountMinor: input.amountMinor,
      currency: goal.currency,
      date: input.date,
      notes: input.notes ?? "",
      createdAt: timestamp,
    });
    await db.savingsContributions.add(contribution);

    const all = await db.savingsContributions.where("goalId").equals(goalId).toArray();
    const saved = all.reduce((sum, entry) => sum + entry.amountMinor, 0);
    if (saved >= goal.targetAmountMinor && goal.status === "active") {
      await db.savingsGoals.put({ ...goal, status: "completed", updatedAt: timestamp });
      const notification = assertValid(notificationSchema, {
        id: newId("ntf"),
        title: `Goal reached: ${goal.name}`,
        description: `You have saved the full target for “${goal.name}”. Nicely done.`,
        type: "savings-milestone",
        read: false,
        createdAt: timestamp,
        relatedHref: "/app/goals",
        dedupeKey: `goal-complete:${goal.id}`,
      });
      const already = await db.notifications.where("dedupeKey").equals(notification.dedupeKey ?? "").first();
      if (!already) await db.notifications.add(notification);
    }
    return contribution;
  });
}

export async function deleteContribution(id: string): Promise<void> {
  const db = getDb();
  await db.transaction("rw", db.savingsGoals, db.savingsContributions, async () => {
    const contribution = await db.savingsContributions.get(id);
    if (!contribution) throw new DomainError("NOT_FOUND", "That contribution no longer exists.");
    await db.savingsContributions.delete(id);
    const goal = await db.savingsGoals.get(contribution.goalId);
    if (!goal) return;
    const remaining = await db.savingsContributions.where("goalId").equals(goal.id).toArray();
    const saved = remaining.reduce((sum, entry) => sum + entry.amountMinor, 0);
    if (goal.status === "completed" && saved < goal.targetAmountMinor) {
      await db.savingsGoals.put({ ...goal, status: "active", updatedAt: nowIso() });
    }
  });
}
