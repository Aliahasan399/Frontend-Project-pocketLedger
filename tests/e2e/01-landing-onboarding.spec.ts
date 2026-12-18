import { expect, test } from "@playwright/test";
import { expectNoHorizontalOverflow, watchForErrors } from "./helpers";

test.describe("landing page", () => {
  test("renders the hero, sections, FAQ, walkthrough tabs, and footer without console errors", async ({ page }) => {
    const watcher = watchForErrors(page);
    await page.goto("/");

    await expect(page).toHaveTitle(/PocketLedger/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Your money deserves a clearer picture.");
    await expect(page.getByRole("link", { name: "Explore Demo" }).first()).toBeVisible();

    for (const id of ["product", "features", "product-tour", "privacy", "about", "faq"]) {
      await expect(page.locator(`#${id}`)).toBeAttached();
    }

    // FAQ items open with native details/summary.
    const firstFaq = page.locator("#faq details").first();
    await firstFaq.locator("summary").click();
    await expect(firstFaq).toHaveAttribute("open", "");

    // The walkthrough switches panels.
    await page.getByRole("tab", { name: /Organize/ }).click();
    await expect(page.locator("#product-tour [role=tabpanel]")).toContainText("seven-step wizard");
    await page.getByRole("tab", { name: /Understand/ }).click();
    await expect(page.locator("#product-tour [role=tabpanel]")).toContainText("deterministic functions");

    // Footer links resolve to documentation pages.
    await expect(page.getByRole("link", { name: "Docs hub" })).toHaveAttribute("href", "/docs");

    await expectNoHorizontalOverflow(page);
    expect(watcher.errors).toEqual([]);
  });

  test("docs, privacy, and 404 pages render with working links", async ({ page }) => {
    const watcher = watchForErrors(page);
    await page.goto("/docs");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("How PocketLedger is");
    await expect(page.getByRole("heading", { name: "Architecture" })).toBeVisible();

    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Your ledger stays");
    await expect(page.getByRole("heading", { name: "What a real bank integration would require" })).toBeVisible();

    await page.goto("/this-route-does-not-exist");
    await expect(page.getByRole("heading", { name: /This page isn’t in the books/i })).toBeVisible();
    // The browser itself logs the expected 404 document response; nothing else should fail.
    expect(watcher.errors.filter((message) => !/status of 404/i.test(message))).toEqual([]);
  });
});

test.describe("first visit onboarding", () => {
  test("landing → Explore Demo → onboarding with sample data → dashboard", async ({ page }) => {
    const watcher = watchForErrors(page);
    await page.goto("/");
    await page.getByRole("link", { name: "Explore Demo" }).first().click();
    await page.waitForURL("**/onboarding", { timeout: 30_000 });

    await expect(page.getByRole("heading", { name: /Your money deserves a clearer picture/i })).toBeVisible();
    await page.getByRole("button", { name: /Get started/i }).click();

    // Step 2 — preferences
    await page.getByLabel(/What should we call you/i).fill("Ayesha Rahman");
    await expect(page.getByRole("radio", { name: "Light" })).toBeVisible();
    await page.getByRole("button", { name: /^Continue$/ }).click();

    // Step 3 — optional income estimate
    await page.getByLabel(/Monthly income estimate/i).fill("85000");
    await page.getByRole("button", { name: /^Continue$/ }).click();

    // Step 4 — budget (demo scenario includes budgets)
    await expect(page.getByText(/sample scenario already includes budgets/i)).toBeVisible();
    await page.getByRole("button", { name: /^Continue$/ }).click();

    // Step 5 — data source defaults to sample data
    await expect(page.getByRole("radio", { name: /Load sample data/ })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: /University student/ }).click();
    await expect(page.getByRole("button", { name: /University student/ })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: /Salaried employee/ }).click();
    await page.getByRole("button", { name: /^Continue$/ }).click();

    // Step 6 — summary and finish
    await expect(page.getByRole("heading", { name: /Everything is ready, Ayesha/i })).toBeVisible();
    await expect(page.getByText(/Sample data — Salaried employee/)).toBeVisible();
    await page.getByRole("button", { name: /Enter PocketLedger/i }).click();

    await page.waitForURL(/\/app$/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Ayesha");
    await expect(page.getByTestId("stat-total-balance")).toBeVisible();
    await expect(page.getByText("Spending overview").first()).toBeVisible();
    await expect(page.getByText("Where the money went").first()).toBeVisible();
    await expect(page.getByText("Upcoming payments").first()).toBeVisible();
    await expect(page.getByText("Savings goals").first()).toBeVisible();
    await expect(page.getByText("Smart insights").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // Persistence: reload keeps the workspace and does not redirect to onboarding.
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Ayesha");
    await expect(page).toHaveURL(/\/app$/);
    expect(watcher.errors).toEqual([]);
  });

  test("starting empty shows the dashboard empty state and creates no demo transactions", async ({ page }) => {
    await page.goto("/onboarding");
    await page.getByRole("button", { name: /Get started/i }).click();
    await page.getByRole("button", { name: /^Continue$/ }).click(); // preferences defaults
    await page.getByRole("button", { name: /Skip this step/i }).click(); // skip income
    // Budget step (demo is still the default data source, so it notes budgets are included)
    await page.getByRole("button", { name: /^Continue$/ }).click();
    await page.getByRole("radio", { name: /Start with an empty workspace/ }).click();
    await page.getByRole("button", { name: /^Continue$/ }).click();
    await expect(page.getByText("Empty workspace", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Enter PocketLedger/i }).click();
    await page.waitForURL(/\/app$/, { timeout: 30_000 });

    await expect(page.getByText("No financial activity yet")).toBeVisible();
    await page.goto("/app/transactions");
    await expect(page.getByText("No transactions yet")).toBeVisible();
    await page.goto("/app/accounts");
    await expect(page.getByText("No active accounts")).toBeVisible();
  });
});
