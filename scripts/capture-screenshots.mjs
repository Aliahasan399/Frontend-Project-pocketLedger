import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const OUT = path.resolve("docs/screenshots");
fs.mkdirSync(OUT, { recursive: true });

const SAMPLE_CSV = [
  "Transaction Date,Description,Merchant,Debit,Credit,Currency",
  '05/12/2026,"Weekly groceries",Shwapno,"2,450.00",,BDT',
  '06/12/2026,Ride to office,Uber,320.00,,BDT',
  '07/12/2026,Client payment,Northwind Studio,,"12,000.00",BDT',
  '08/12/2026,Returned order refund,Daraz,,850.00,BDT',
].join("\n");

const browser = await chromium.launch({ channel: "chrome", headless: true });

async function shot(page, name, opts = {}) {
  await page.waitForTimeout(opts.wait ?? 650);
  await page.screenshot({ path: path.join(OUT, name), fullPage: opts.fullPage ?? true });
  console.log("captured", name);
}

// ---------- Desktop: landing ----------
const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
const page = await desktop.newPage();
await page.goto(BASE + "/", { waitUntil: "networkidle" });
await shot(page, "landing-page.png", { fullPage: false, wait: 300 });
await page.locator("#features").scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(OUT, "landing-features.png") });
console.log("captured landing-features.png");

// ---------- Onboarding ----------
await page.goto(BASE + "/onboarding");
await page.getByRole("heading", { name: /Your money deserves a clearer picture/i }).waitFor();
await shot(page, "onboarding.png", { fullPage: false, wait: 400 });

// ---------- Enter the demo workspace (Salaried employee scenario) ----------
await page.goto(BASE + "/app");
await page.waitForURL("**/onboarding", { timeout: 30000 });
await page.getByRole("button", { name: /skip setup and explore the demo/i }).click();
await page.waitForURL(/\/app$/, { timeout: 30000 });
await page.getByTestId("stat-total-balance").waitFor();
// Let the "demo workspace loaded" toast dismiss so the screenshots show only the workspace.
await page.locator("[data-sonner-toast]").first().waitFor({ state: "detached", timeout: 9000 }).catch(() => {});
await page.waitForTimeout(1100);
await shot(page, "dashboard-light.png", { wait: 500 });

// Dark theme
await page.getByRole("button", { name: /Theme: .*Change theme/ }).click();
await page.getByRole("menuitemradio", { name: "Dark" }).click();
await page.waitForTimeout(900);
await shot(page, "dashboard-dark.png", { wait: 400 });
await page.getByRole("button", { name: /Theme: .*Change theme/ }).click();
await page.getByRole("menuitemradio", { name: "Light" }).click();
await page.waitForTimeout(600);

// ---------- Workspace pages ----------
const routes = [
  ["/app/transactions", "transactions.png", 700],
  ["/app/budgets", "budgets.png", 700],
  ["/app/accounts", "accounts.png", 700],
  ["/app/recurring", "recurring.png", 700],
  ["/app/goals", "savings-goals.png", 700],
  ["/app/reports", "analytics.png", 1600],
  ["/app/calendar", "calendar.png", 700],
  ["/app/insights", "insights.png", 900],
  ["/app/settings?tab=profile", "settings-profile.png", 700],
  ["/app/settings?tab=categories", "settings-categories.png", 700],
  ["/app/settings?tab=rules", "settings-rules.png", 700],
  ["/app/settings?tab=data", "settings-data.png", 700],
];
for (const [route, file, wait] of routes) {
  await page.goto(BASE + route);
  await page.locator("main#main-content h1").first().waitFor();
  await shot(page, file, { wait });
}

// ---------- CSV import wizard preview ----------
await page.goto(BASE + "/app/transactions");
await page.getByRole("button", { name: "Import CSV" }).first().click();
const dialog = page.getByRole("dialog");
await dialog.locator('input[type="file"]').setInputFiles({
  name: "statement.csv",
  mimeType: "text/csv",
  buffer: Buffer.from(SAMPLE_CSV, "utf8"),
});
await dialog.getByText("First rows").waitFor();
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(OUT, "csv-import.png") });
console.log("captured csv-import.png");

// ---------- Command palette ----------
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
await page.keyboard.press("Control+k");
await page.getByRole("dialog", { name: /Search PocketLedger/i }).waitFor();
await page.keyboard.type("groceries");
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(OUT, "command-palette.png") });
console.log("captured command-palette.png");
await desktop.close();

// ---------- Mobile (390 × 844) ----------
const mobile = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  colorScheme: "light",
});
const mpage = await mobile.newPage();
await mpage.goto(BASE + "/app");
await mpage.waitForURL("**/onboarding", { timeout: 30000 });
await mpage.getByRole("button", { name: /skip setup and explore the demo/i }).click();
await mpage.waitForURL(/\/app$/, { timeout: 30000 });
await mpage.getByTestId("stat-total-balance").waitFor();
await mpage.locator("[data-sonner-toast]").first().waitFor({ state: "detached", timeout: 9000 }).catch(() => {});
await mpage.waitForTimeout(1000);
await mpage.screenshot({ path: path.join(OUT, "mobile-dashboard.png"), fullPage: false });
console.log("captured mobile-dashboard.png");
for (const [route, file] of [
  ["/app/transactions", "mobile-transactions.png"],
  ["/app/reports", "mobile-reports.png"],
  ["/app/budgets", "mobile-budgets.png"],
]) {
  await mpage.goto(BASE + route);
  await mpage.locator("main#main-content h1").first().waitFor();
  await mpage.waitForTimeout(900);
  await mpage.screenshot({ path: path.join(OUT, file), fullPage: false });
  console.log("captured", file);
}
await mobile.close();
await browser.close();
console.log("done");
