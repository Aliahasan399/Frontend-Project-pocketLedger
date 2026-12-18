import type { ThemePreference } from "@/types/domain";

export const THEME_STORAGE_KEY = "pocketledger:theme";
export const REDUCED_MOTION_STORAGE_KEY = "pocketledger:reduced-motion";

const DARK_QUERY = "(prefers-color-scheme: dark)";

export function readStoredTheme(): ThemePreference {
  if (typeof window === "undefined") return "system";
  const value = window.localStorage.getItem(THEME_STORAGE_KEY);
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

export function readStoredReducedMotion(): "system" | "reduce" {
  if (typeof window === "undefined") return "system";
  return window.localStorage.getItem(REDUCED_MOTION_STORAGE_KEY) === "reduce" ? "reduce" : "system";
}

function resolveTheme(theme: ThemePreference): "light" | "dark" {
  if (theme !== "system") return theme;
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

/**
 * Applies the theme to <html> and mirrors it to localStorage so the inline
 * script in the document head can paint the right theme before hydration.
 */
export function applyTheme(theme: ThemePreference) {
  if (typeof window === "undefined") return;
  const root = document.documentElement;
  const resolved = resolveTheme(theme);
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved;
  root.dataset.theme = resolved;
  window.localStorage.setItem(THEME_STORAGE_KEY, theme);
}

export function applyReducedMotion(preference: "system" | "reduce") {
  if (typeof window === "undefined") return;
  document.documentElement.dataset.reducedMotion = preference === "reduce" ? "true" : "false";
  window.localStorage.setItem(REDUCED_MOTION_STORAGE_KEY, preference);
}

/** Keeps `system` themes in sync with OS changes. Returns a cleanup function. */
export function watchSystemTheme(onChange: () => void): () => void {
  const media = window.matchMedia(DARK_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
