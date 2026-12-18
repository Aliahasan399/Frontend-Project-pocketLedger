"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { loadAppData, type AppData } from "@/lib/db/app-data";

/**
 * Subscribes to every PocketLedger table. Any repository write re-runs the
 * query and updates every screen that reads it. Returns `undefined` while the
 * first snapshot loads (Dexie never runs the querier during SSR).
 */
export function useAppData(): AppData | undefined {
  return useLiveQuery(() => loadAppData(), [], undefined);
}
