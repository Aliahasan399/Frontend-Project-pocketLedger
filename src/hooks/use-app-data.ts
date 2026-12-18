"use client";

import { createContext, useContext } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { loadAppData, type AppData } from "@/lib/db/app-data";

const AppDataContext = createContext<AppData | undefined>(undefined);

/**
 * Shares the workspace snapshot loaded by the app shell. Components rendered
 * inside the shell read it synchronously from context, so dialogs and forms
 * never capture empty defaults on their first render while IndexedDB resolves.
 */
export const AppDataProvider = AppDataContext.Provider;

/** Returns the workspace snapshot, or `undefined` while it is still loading. */
export function useAppData(): AppData | undefined {
  const shared = useContext(AppDataContext);
  // Outside the shell (onboarding, tests) this falls back to a live IndexedDB query.
  const queried = useLiveQuery(async () => (shared ? shared : loadAppData()), [shared], shared);
  return shared ?? queried;
}
