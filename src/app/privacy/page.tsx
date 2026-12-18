import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Database, EyeOff, FlaskConical, Server, ShieldCheck } from "lucide-react";
import { siteConfig } from "@/constants/site";
import { LandingNav } from "@/features/landing/landing-nav";
import { Logo } from "@/components/shared/logo";

export const metadata: Metadata = {
  title: "Privacy",
  description: "How PocketLedger handles your data: local-first storage, its real limits, what is simulated, and what a secure bank integration would require.",
};

const SECTIONS = [
  {
    icon: Database,
    title: "Where your data is stored",
    body: [
      "Accounts, transactions, budgets, recurring payments, goals, contributions, categorization rules, notifications, exchange rates, reminders, and most preferences are stored in this browser’s IndexedDB database named “pocketledger”.",
      "Theme, reduced-motion, sidebar, and reporting-period preferences are stored in localStorage keys prefixed with “pocketledger:”.",
      "There is no PocketLedger account and no cloud copy. If you open the app in another browser or device, you start from a clean workspace unless you import a backup you exported yourself.",
    ],
  },
  {
    icon: EyeOff,
    title: "What browser storage is — and is not",
    body: [
      "IndexedDB and localStorage are not encrypted for you. Anyone with access to this browser profile or device can read the data, and some browser extensions can as well.",
      "Clearing this site’s data, using private windows, or resetting the application erases the ledger. Export a JSON backup from Settings → Data before doing so.",
      "PocketLedger makes no claims of bank-grade security, encryption at rest, or any certification, because none would be true of a browser-only app.",
    ],
  },
  {
    icon: Server,
    title: "What leaves your browser",
    body: [
      "Nothing. The application has no backend, no analytics product, no advertising pixels, and no error-reporting SDK.",
      "PocketLedger is hosted as a static portfolio site on GitHub Pages. GitHub serves the HTML, CSS, JavaScript, and font files and may keep standard access logs under its own privacy statement; the app itself never sends your ledger data.",
      "CSV files are parsed on this device and never uploaded. Exports are generated in memory and downloaded directly. Demo scenarios and simulated bank connections are created locally.",
      "Fonts are bundled at build time through Next.js font optimization; charts, icons, and styles ship with the app.",
    ],
  },
  {
    icon: FlaskConical,
    title: "What is simulated",
    body: [
      "“Connect demo bank” adds sample accounts and transactions from clearly labelled demo institutions. No bank login is opened, no credentials are requested, and no network request is made.",
      "Four demo scenarios generate fictional ledgers relative to today and tag every record as demo so they can be cleared without touching your own data.",
      "Exchange rates are manual values you type. They are never fetched live and never presented as current market rates.",
    ],
  },
  {
    icon: ShieldCheck,
    title: "What a real bank integration would require",
    body: [
      "A real Plaid integration needs server-side routes: create a Link token, launch Plaid Link with that token, exchange the public token for an access token on the server, store access tokens encrypted outside the browser, and fetch or sync transactions via webhooks or polling.",
      "Putting Plaid secrets or access tokens in browser code would expose them. PocketLedger therefore ships the Plaid provider disabled and explains the boundary instead of faking a connection or showing a misleading success message.",
      "The demo provider implements the same interface a future server-backed provider would use, so the UI can be exercised without pretending to be real banking.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <LandingNav />
      <main className="mx-auto w-full max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />
          Back to home
        </Link>
        <p className="mt-8 text-[11px] font-medium tracking-[0.18em] text-primary uppercase">Privacy &amp; data</p>
        <h1 className="font-display mt-3 text-[40px] leading-[1.05] tracking-tight sm:text-[52px]">
          Your ledger stays <em>in your browser.</em>
        </h1>
        <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
          PocketLedger is local-first by design. This page explains exactly where your data lives, what the limits of browser storage are, what is simulated, and
          what real bank connectivity would require.
        </p>
        <p className="mt-5 max-w-2xl rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground">Portfolio demo:</span> This is a public portfolio project hosted on GitHub Pages. Please do not enter real
          bank credentials, card numbers, or other sensitive banking information. Your ledger stays in this browser profile; it is not uploaded or synced.
        </p>

        <div className="mt-10 space-y-4">
          {SECTIONS.map((section) => {
            const Icon = section.icon;
            return (
              <section key={section.title} className="rounded-2xl border border-border bg-card p-6">
                <div className="flex items-center gap-3">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <h2 className="text-lg font-semibold tracking-tight">{section.title}</h2>
                </div>
                <ul className="mt-4 list-disc space-y-2.5 pl-5 text-sm leading-relaxed text-muted-foreground marker:text-muted-foreground/50">
                  {section.body.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        <div className="mt-10 flex flex-wrap gap-2 text-sm">
          <Link href="/docs" className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 font-medium text-primary-foreground hover:bg-primary/90">
            Documentation hub
          </Link>
          <a
            href={`${siteConfig.links.github}/blob/main/docs/SECURITY_AND_PRIVACY.md`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-4 font-medium hover:bg-muted"
          >
            Security &amp; privacy notes <ArrowUpRight className="size-4" aria-hidden />
          </a>
        </div>
      </main>
      <footer className="mt-10 border-t border-border">
        <div className="mx-auto flex w-full max-w-4xl flex-col items-start justify-between gap-3 px-5 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:px-8">
          <Logo />
          <p>© {new Date().getFullYear()} PocketLedger · frontend portfolio project</p>
        </div>
      </footer>
    </div>
  );
}
