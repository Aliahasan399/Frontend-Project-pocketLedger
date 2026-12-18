"use client";

import { useUIStore } from "@/stores/ui-store";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const SHORTCUT_GROUPS: { title: string; items: { keys: string[]; label: string }[] }[] = [
  {
    title: "Anywhere in the workspace",
    items: [
      { keys: ["Ctrl", "K"], label: "Open the command palette and global search" },
      { keys: ["/"], label: "Jump straight to search" },
      { keys: ["N"], label: "Add a new transaction" },
      { keys: ["Q"], label: "Open quick expense entry" },
      { keys: ["?"], label: "Show this shortcut reference" },
      { keys: ["Esc"], label: "Close the active dialog, menu, or sheet" },
    ],
  },
  {
    title: "In the command palette",
    items: [
      { keys: ["↑", "↓"], label: "Move between results" },
      { keys: ["Enter"], label: "Open the highlighted result" },
      { keys: ["Esc"], label: "Close the palette" },
    ],
  },
  {
    title: "Good to know",
    items: [
      { keys: ["Tab"], label: "Move focus through every control" },
      { keys: ["Enter"], label: "Submit the focused form" },
    ],
  },
];

export function ShortcutsDialog() {
  const open = useUIStore((state) => state.shortcutsOpen);
  const setOpen = useUIStore((state) => state.setShortcutsOpen);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Shortcuts never fire while you are typing in a text field.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="space-y-2">
              <h3 className="text-[11px] font-medium tracking-[0.14em] text-muted-foreground uppercase">{group.title}</h3>
              <ul className="divide-y divide-border/70 rounded-lg border border-border">
                {group.items.map((item) => (
                  <li key={item.label} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="text-muted-foreground">{item.label}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {item.keys.map((key) => (
                        <kbd
                          key={key}
                          className="rounded-md border border-border bg-muted px-1.5 py-0.5 font-sans text-[11px] font-medium text-foreground"
                        >
                          {key}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
