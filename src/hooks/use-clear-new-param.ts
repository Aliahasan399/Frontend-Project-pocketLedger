"use client";

import { useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Removes a one-off `?new=1` query flag after the create dialog it opened has
 * been dismissed, so refreshing the page does not reopen the dialog.
 */
export function useClearNewParam(): () => void {
  const router = useRouter();
  const pathname = usePathname();

  return useCallback(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has("new")) return;
    params.delete("new");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [router, pathname]);
}
