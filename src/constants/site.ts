export const siteConfig = {
  name: "PocketLedger",
  tagline: "Take control of your money. One clear decision at a time.",
  description:
    "PocketLedger is a local-first personal finance workspace for tracking spending, planning budgets, managing recurring bills, and building savings goals.",
  url: "https://pocketledger.example",
  // Configurable destinations; set real URLs in .env.local when publishing.
  links: {
    github:
      process.env.NEXT_PUBLIC_GITHUB_URL ??
      "https://github.com/Aliahasan399/Frontend-Project-pocketLedger",
    portfolio: process.env.NEXT_PUBLIC_PORTFOLIO_URL ?? "",
    docs: "/docs",
    support: process.env.NEXT_PUBLIC_SUPPORT_URL ?? "",
  },
} as const;
