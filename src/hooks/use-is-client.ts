"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * True after hydration on the client, false during server rendering.
 * Preferred over a `useState` + `useEffect` pair for hydration-safe gates
 * because it never triggers an extra cascading render.
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
