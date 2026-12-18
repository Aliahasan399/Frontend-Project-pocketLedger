"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { applyTheme, readStoredTheme, watchSystemTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { ThemePreference } from "@/types/domain";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** The <html> class is the single source of truth; observe it for external changes. */
function subscribeToThemeClass(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

function isDocumentDark(): boolean {
  return document.documentElement.classList.contains("dark");
}

/** Light/dark switch for public pages; persists to the same key the app reads. */
export function LandingThemeToggle({ className }: { className?: string }) {
  const isDark = useSyncExternalStore(subscribeToThemeClass, isDocumentDark, () => false);

  // Follow OS changes while the stored preference is "system".
  useEffect(() => {
    if (readStoredTheme() !== "system") return;
    return watchSystemTheme(() => applyTheme("system"));
  }, []);

  const toggle = () => {
    const next: ThemePreference = isDark ? "light" : "dark";
    applyTheme(next);
  };

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggle}
      className={cn("rounded-full", className)}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
    >
      {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </Button>
  );
}

const THEME_ICONS: Record<ThemePreference, typeof Sun> = {
  light: Sun,
  dark: Moon,
  system: Monitor,
};

const THEME_LABELS: Record<ThemePreference, string> = {
  light: "Light",
  dark: "Dark",
  system: "System",
};

/** Three-way theme picker used in the app header and settings. */
export function ThemeMenu({ value, onChange }: { value: ThemePreference; onChange: (theme: ThemePreference) => void }) {
  const Icon = THEME_ICONS[value];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="rounded-full" aria-label={`Theme: ${THEME_LABELS[value]}. Change theme`}>
          <Icon className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuRadioGroup value={value} onValueChange={(next) => onChange(next as ThemePreference)}>
          {(Object.keys(THEME_ICONS) as ThemePreference[]).map((key) => {
            const OptionIcon = THEME_ICONS[key];
            return (
              <DropdownMenuRadioItem key={key} value={key}>
                <OptionIcon className="size-4" aria-hidden />
                {THEME_LABELS[key]}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Segmented appearance control for the settings page. */
export function ThemeSegmented({
  value,
  onChange,
  idPrefix = "theme",
}: {
  value: ThemePreference;
  onChange: (theme: ThemePreference) => void;
  idPrefix?: string;
}) {
  const options: { value: ThemePreference; label: string; icon: ReactNode }[] = [
    { value: "light", label: "Light", icon: <Sun className="size-4" aria-hidden /> },
    { value: "dark", label: "Dark", icon: <Moon className="size-4" aria-hidden /> },
    { value: "system", label: "System", icon: <Monitor className="size-4" aria-hidden /> },
  ];
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
      {options.map((option) => {
        const selected = value === option.value;
        return (
          <button
            key={option.value}
            id={`${idPrefix}-${option.value}`}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected
                ? "border-primary bg-primary/5 text-foreground"
                : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
