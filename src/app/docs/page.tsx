import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, BookOpen, Code2, Database, FileSpreadsheet, FlaskConical, ShieldCheck, Sigma } from "lucide-react";
import { siteConfig } from "@/constants/site";
import { LandingNav } from "@/features/landing/landing-nav";
import { Logo } from "@/components/shared/logo";

export const metadata: Metadata = {
  title: "Documentation",
  description: "Technical documentation for PocketLedger: architecture, data model, financial calculations, CSV import, privacy boundary, and testing.",
};

const DOCS = [
  { file: "README.md", href: `${siteConfig.links.github}/blob/main/README.md`, title: "README", icon: BookOpen, description: "Project overview, features, screenshots, stack, installation, scripts, design decisions, known limitations, and future improvements." },
  { file: "ARCHITECTURE.md", href: `${siteConfig.links.github}/blob/main/docs/ARCHITECTURE.md`, title: "Architecture", icon: Code2, description: "Route structure, the client shell, feature-oriented folders, the pure calculation engine, repository layer, state management, and rendering strategy." },
  { file: "DATA_MODEL.md", href: `${siteConfig.links.github}/blob/main/docs/DATA_MODEL.md`, title: "Data model", icon: Database, description: "Twelve IndexedDB tables, relationships, monetary representation in integer minor units, integrity rules, and how to add a schema version safely." },
  { file: "FINANCIAL_CALCULATIONS.md", href: `${siteConfig.links.github}/blob/main/docs/FINANCIAL_CALCULATIONS.md`, title: "Financial calculations", icon: Sigma, description: "Exact definitions for account balances, cash flow, savings rate, budget usage, refunds, transfers, recurring equivalents, goal projections, and rounding." },
  { file: "CSV_IMPORT.md", href: `${siteConfig.links.github}/blob/main/docs/CSV_IMPORT.md`, title: "CSV import", icon: FileSpreadsheet, description: "The seven-step wizard, header heuristics, strict date-format detection, debit/credit and signed layouts, duplicate fingerprints, atomic writes, and error reports." },
  { file: "SECURITY_AND_PRIVACY.md", href: `${siteConfig.links.github}/blob/main/docs/SECURITY_AND_PRIVACY.md`, title: "Security & privacy", icon: ShieldCheck, description: "Local-first storage boundaries, the honest limits of IndexedDB and localStorage, what a real Plaid integration needs on the server, and why it is disabled here." },
  { file: "TESTING.md", href: `${siteConfig.links.github}/blob/main/docs/TESTING.md`, title: "Testing", icon: FlaskConical, description: "Unit, repository, component, and Playwright end-to-end tests: what each layer covers, how to run them, and how to interpret the results." },
  { file: "CASE_STUDY.md", href: `${siteConfig.links.github}/blob/main/docs/CASE_STUDY.md`, title: "Portfolio case study", icon: BookOpen, description: "The challenge, engineering approach, complex problems solved, key decisions, and results backed only by verified evidence." },
];

export default function DocsPage() {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <LandingNav />
      <main className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-8 sm:py-16">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />
          Back to home
        </Link>
        <p className="mt-8 text-[11px] font-medium tracking-[0.18em] text-primary uppercase">Documentation</p>
        <h1 className="font-display mt-3 text-[40px] leading-[1.05] tracking-tight sm:text-[52px]">
          How PocketLedger is <em>built and verified.</em>
        </h1>
        <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
          The long-form documentation lives as Markdown files in the repository under <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[13px]">docs/</code> and
          is linked below. Everything in it is written against the shipped code — no invented benchmarks, users, or integrations.
        </p>

        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {DOCS.map((doc) => {
            const Icon = doc.icon;
            return (
              <a
                key={doc.file}
                href={doc.href}
                target="_blank"
                rel="noreferrer"
                className="group flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <ArrowUpRight className="size-4 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden />
                </div>
                <div>
                  <h2 className="text-base font-semibold tracking-tight">{doc.title}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{doc.description}</p>
                </div>
                <p className="mt-auto font-mono text-[11px] text-muted-foreground">{doc.file === "README.md" ? "README.md · repository root" : `docs/${doc.file}`}</p>
              </a>
            );
          })}
        </div>

        <section className="mt-12 grid gap-4 rounded-2xl border border-border bg-muted/30 p-6 sm:grid-cols-3">
          <div>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Source</p>
            <p className="mt-1.5 text-sm">Next.js 16 App Router · React 19 · strict TypeScript · Tailwind CSS v4</p>
          </div>
          <div>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Data layer</p>
            <p className="mt-1.5 text-sm">Dexie over IndexedDB · Zod validation · pure calculation modules · atomic writes</p>
          </div>
          <div>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Verification</p>
            <p className="mt-1.5 text-sm">Vitest unit &amp; repository tests · Playwright end-to-end flows · production build &amp; type checks</p>
          </div>
        </section>

        <div className="mt-10 flex flex-wrap items-center gap-3 text-sm">
          <Link href="/app" className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 font-medium text-primary-foreground hover:bg-primary/90">
            Open the demo app
          </Link>
          <a href={siteConfig.links.github} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-4 font-medium hover:bg-muted">
            View source on GitHub
          </a>
        </div>
      </main>
      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-5xl flex-col items-start justify-between gap-3 px-5 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:px-8">
          <Logo />
          <p>© {new Date().getFullYear()} PocketLedger · frontend portfolio project</p>
        </div>
      </footer>
    </div>
  );
}
