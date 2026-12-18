import { getDb } from "@/lib/db/database";
import { notificationSchema } from "@/lib/db/schemas";
import { newId, nowIso } from "@/lib/utils";
import type { AppNotification, NotificationType } from "@/types/domain";
import { assertValid } from "@/lib/repositories/validation";

export interface NotificationInput {
  title: string;
  description: string;
  type: NotificationType;
  relatedHref?: string | null;
  dedupeKey?: string | null;
  createdAt?: string;
}

/**
 * Adds a notification, skipping it when a notification with the same
 * dedupeKey already exists. Returns null for skipped entries.
 */
export async function addNotification(input: NotificationInput): Promise<AppNotification | null> {
  const db = getDb();
  const candidate = assertValid(notificationSchema, {
    id: newId("ntf"),
    title: input.title,
    description: input.description,
    type: input.type,
    read: false,
    createdAt: input.createdAt ?? nowIso(),
    relatedHref: input.relatedHref ?? null,
    dedupeKey: input.dedupeKey ?? null,
  });
  if (candidate.dedupeKey) {
    const existing = await db.notifications.where("dedupeKey").equals(candidate.dedupeKey).first();
    if (existing) return null;
  }
  await db.notifications.add(candidate);
  return candidate;
}

export async function addNotifications(inputs: NotificationInput[]): Promise<number> {
  if (inputs.length === 0) return 0;
  const db = getDb();
  let created = 0;
  await db.transaction("rw", db.notifications, async () => {
    for (const input of inputs) {
      const result = await addNotification(input);
      if (result) created += 1;
    }
  });
  return created;
}

export async function markNotificationRead(id: string, read = true): Promise<void> {
  const db = getDb();
  await db.notifications.update(id, { read });
}

export async function markAllNotificationsRead(): Promise<void> {
  const db = getDb();
  const unread = await db.notifications.filter((item) => !item.read).toArray();
  if (unread.length === 0) return;
  await db.notifications.bulkPut(unread.map((item) => ({ ...item, read: true })));
}

export async function deleteNotification(id: string): Promise<void> {
  const db = getDb();
  await db.notifications.delete(id);
}

export async function clearNotifications(): Promise<void> {
  const db = getDb();
  await db.notifications.clear();
}
