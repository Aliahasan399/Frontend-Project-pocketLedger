import { expect, test } from "@playwright/test";
import { enterDemo, expectNoHorizontalOverflow, gotoApp, watchForErrors } from "./helpers";

const APP_ROUTES: { path: string; heading: RegExp }[] = [
  { path: "/app", heading: /Good (morning|afternoon|evening)/ },
  { path: "/app/transactions", heading: /Transactions/ },
  { path: "/app/budgets", heading: /Budgets/ },
  { path: "/app/accounts", heading: /Accounts/ },
  { path: "/app/recurring", heading: /Recurring payments/ },
  { path: "/app/goals", heading: /Savings goals/ },
  { path: "/app/reports", heading: /Reports & analytics/ },
  { path: "/app/calendar", heading: /Financial calendar/ },
  { path: "/app/insights", heading: /Insights/ },
  { path: "/app/settings", heading: /Settings/ },
];

test.describe("desktop workspace, shortcuts, and every route", () => {
  test("visits every route without overflow or console errors, and shortcuts work", async ({ page }) => {
    const watcher = watchForErrors(page);
    await enterDemo(page);

    for (const route of APP_ROUTES) {
      await gotoApp(page, route.path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(route.heading);
      await expectNoHorizontalOverflow(page);
    }

    // Command palette via Ctrl+K and transaction search inside it.
    await gotoApp(page, "/app");
    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog", { name: /Search PocketLedger/i });
    await expect(palette).toBeVisible();
    await page.keyboard.type("Netflix");
    await expect(palette.getByRole("option", { name: /Netflix/ }).first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(palette).toBeHidden();

    // N opens the transaction dialog, Esc closes it.
    await page.keyboard.press("n");
    const transactionDialog = page.getByRole("dialog", { name: "Add transaction" });
    await expect(transactionDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(transactionDialog).toBeHidden();

    // Q opens quick expense.
    await page.keyboard.press("q");
    const quick = page.getByRole("dialog", { name: /Quick expense/i });
    await expect(quick).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(quick).toBeHidden();

    // ? opens the shortcut reference.
    await page.keyboard.press("?");
    await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
    await page.keyboard.press("Escape");

    // Theme switching updates the document class and persists.
    await page.getByRole("button", { name: /Theme: .*Change theme/ }).click();
    await page.getByRole("menuitemradio", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.getByRole("button", { name: /Theme: .*Change theme/ }).click();
    await page.getByRole("menuitemradio", { name: "Light" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);

    // Notification center opens from the bell.
    await page.getByRole("button", { name: /^Notifications/ }).click();
    await expect(page.getByRole("dialog", { name: "Notifications" })).toBeVisible();
    await page.keyboard.press("Escape");

    expect(watcher.errors).toEqual([]);
  });
});

test.describe("mobile experience (390 × 844)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("bottom navigation, More sheet, drawer, and all routes fit the viewport", async ({ page }) => {
    const watcher = watchForErrors(page);
    await enterDemo(page);

    const bottomNav = page.getByRole("navigation", { name: "Mobile primary navigation" });
    await expect(bottomNav).toBeVisible();
    await expect(bottomNav.getByRole("link", { name: "Dashboard" })).toBeVisible();
    await expect(bottomNav.getByRole("link", { name: "Transactions" })).toBeVisible();
    await expect(bottomNav.getByRole("link", { name: "Budgets" })).toBeVisible();
    await expect(bottomNav.getByRole("link", { name: "Goals" })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // Bottom nav navigation
    await bottomNav.getByRole("link", { name: "Transactions" }).click();
    await expect(page).toHaveURL(/\/app\/transactions$/);
    await expect(page.getByRole("heading", { name: "Transactions", level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // More sheet → Reports
    await bottomNav.getByRole("button", { name: "More navigation and quick actions" }).click();
    const moreSheet = page.getByRole("dialog", { name: "More in PocketLedger" });
    await expect(moreSheet).toBeVisible();
    await moreSheet.getByRole("link", { name: "Reports" }).click();
    await expect(page).toHaveURL(/\/app\/reports$/);
    await expect(moreSheet).toBeHidden();

    // Drawer → Settings
    await page.getByRole("button", { name: "Open navigation menu" }).click();
    const drawer = page.getByRole("dialog", { name: /PocketLedger/ });
    await expect(drawer).toBeVisible();
    await drawer.getByRole("link", { name: /Settings/ }).first().click();
    await expect(page).toHaveURL(/\/app\/settings$/);
    await expect(drawer).toBeHidden();

    for (const route of APP_ROUTES) {
      await gotoApp(page, route.path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(route.heading);
      await expectNoHorizontalOverflow(page);
    }

    // A key mobile flow: quick expense works through the More sheet.
    await gotoApp(page, "/app");
    await bottomNav.getByRole("button", { name: "More navigation and quick actions" }).click();
    await page.getByRole("dialog", { name: "More in PocketLedger" }).getByRole("button", { name: "Quick expense" }).click();
    const quick = page.getByRole("dialog", { name: /Quick expense/i });
    await quick.getByLabel(/^Amount \(/i).fill("99");
    await quick.getByLabel(/What was it for/i).fill("Mobile tea break");
    await quick.getByRole("button", { name: "Save expense" }).click();
    await expect(quick).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText("Expense added").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);

    expect(watcher.errors).toEqual([]);
  });

  test("landing page fits a 390px phone without horizontal scroll", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("navigation", { name: "Mobile landing navigation" })).toBeVisible();
    await page.getByRole("navigation", { name: "Mobile landing navigation" }).getByRole("link", { name: "Explore Demo" }).click();
    await page.waitForURL("**/onboarding", { timeout: 30_000 });
  });
});
