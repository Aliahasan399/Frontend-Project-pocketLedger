import Link from "next/link";
import type { Metadata } from "next";
import { Compass } from "lucide-react";
import { Logo } from "@/components/shared/logo";

export const metadata: Metadata = {
  title: "Page not found",
};

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="mx-auto flex h-16 w-full max-w-5xl items-center px-5 sm:px-8">
        <Link href="/" aria-label="PocketLedger home">
          <Logo />
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-4 px-5 py-16 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Compass className="size-5" aria-hidden />
        </span>
        <p className="text-[11px] font-medium tracking-[0.18em] text-primary uppercase">404 · Off the ledger</p>
        <h1 className="font-display text-[40px] leading-[1.05] tracking-tight sm:text-[48px]">
          This page isn’t in the books.
        </h1>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
          The address may be mistyped or the page may have moved. Head back to the landing page or jump straight into your workspace.
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Link href="/" className="inline-flex h-10 items-center rounded-lg border border-border px-4 text-sm font-medium hover:bg-muted">
            Back to home
          </Link>
          <Link href="/app" className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            Open the demo
          </Link>
        </div>
      </main>
    </div>
  );
}
