import { cn } from "@/lib/utils";

/**
 * PocketLedger mark: a rounded account book with a stitched spine and a
 * tab, drawn inline so it inherits theme colours via currentColor.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-primary text-primary-foreground shadow-[0_1px_0_rgba(0,0,0,0.08)]",
        className,
      )}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" fill="none" className="size-5">
        <path d="M6.5 4.5h9.25a2.25 2.25 0 0 1 2.25 2.25v10.5a2.25 2.25 0 0 1-2.25 2.25H6.5a1.5 1.5 0 0 1-1.5-1.5V6a1.5 1.5 0 0 1 1.5-1.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M8.75 4.5v15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M12 9.25h3.75M12 12.25h2.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="16.9" cy="7.1" r="2.35" className="fill-primary" />
        <circle cx="16.9" cy="7.1" r="1.15" fill="currentColor" />
      </svg>
    </span>
  );
}

export function Logo({
  className,
  markClassName,
  showWordmark = true,
}: {
  className?: string;
  markClassName?: string;
  showWordmark?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={markClassName} />
      {showWordmark ? (
        <span className="text-[17px] leading-none font-semibold tracking-tight text-foreground">
          Pocket<span className="font-normal text-muted-foreground">Ledger</span>
        </span>
      ) : null}
    </span>
  );
}
