import { expect, test } from "@playwright/test";
import { addTransaction, enterDemo, gotoApp, selectOption, watchForErrors } from "./helpers";

test.describe("budgets, recurring payments, and goals", () => {
  test.beforeEach(async ({ page }) => {
    await enterDemo(page);
  });

  test("budget is created, counts a related expense, and changes status at thresholds", async ({ page }) => {
    const watcher = watchForErrors(page);

    // Create a dedicated expense category so the budget math is deterministic.
    await gotoApp(page, "/app/settings?tab=categories");
    await page.getByRole("button", { name: "Add category" }).click();
    const categoryDialog = page.getByRole("dialog");
    await categoryDialog.getByLabel("Name", { exact: true }).fill("Playwright Hobby");
    await categoryDialog.getByRole("button", { name: "Add category" }).click();
    await expect(categoryDialog).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText("Category created").first()).toBeVisible();
    await expect(page.getByText("Playwright Hobby", { exact: true }).first()).toBeVisible();

    // Create the monthly budget for it.
    await gotoApp(page, "/app/budgets?new=1");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Create budget" })).toBeVisible();
    await selectOption(page, "What should this budget track?", "Playwright Hobby");
    await expect(dialog.getByLabel("Budget name")).toHaveValue("Playwright Hobby");
    await dialog.getByLabel("Spending limit").fill("1000");
    await dialog.getByRole("button", { name: "Create budget" }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText("Budget created").first()).toBeVisible();

    const card = page.locator('[data-slot="card"]').filter({ hasText: "Playwright Hobby" }).filter({ hasText: "of ৳1,000" });
    await expect(card).toBeVisible();
    await expect(card.getByTestId("budget-percent")).toHaveText("0%");
    await expect(card.getByText("On track").first()).toBeVisible();
    await expect(card.getByText("No spending in this period yet")).toBeVisible();

    // Add a related expense: 850 of 1,000 => 85% => near limit.
    await gotoApp(page, "/app/transactions");
    await addTransaction(page, { amount: "850", description: "Hobby supplies", category: "Playwright Hobby" });
    await gotoApp(page, "/app/budgets");
    await expect(card.getByTestId("budget-percent")).toHaveText("85%");
    await expect(card.getByText("Near limit").first()).toBeVisible();
    await expect(card.getByText("৳850 of ৳1,000")).toBeVisible();

    // Another 200 pushes it over: 105%.
    await gotoApp(page, "/app/transactions");
    await addTransaction(page, { amount: "200", description: "More hobby supplies", category: "Playwright Hobby" });
    await gotoApp(page, "/app/budgets");
    await expect(card.getByTestId("budget-percent")).toHaveText("105%");
    await expect(card.getByText("Over budget").first()).toBeVisible();
    await expect(card.getByText(/৳50 over the limit/)).toBeVisible();

    expect(watcher.errors).toEqual([]);
  });

  test("recurring payment is created for today, recorded once, and advances its due date", async ({ page }) => {
    const watcher = watchForErrors(page);
    await gotoApp(page, "/app/recurring?new=1");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Add recurring payment" })).toBeVisible();
    await dialog.getByLabel("Name", { exact: true }).fill("Test gym membership");
    await dialog.getByLabel(/^Amount \(/i).fill("1500");
    await dialog.getByRole("button", { name: "Add schedule" }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText("Recurring payment added").first()).toBeVisible();

    const row = page.locator("li").filter({ hasText: "Test gym membership" }).filter({ has: page.getByRole("button", { name: "Record" }) });
    await expect(row).toBeVisible();
    await expect(row.getByText("Due today")).toBeVisible();
    await expect(row.getByText("৳1,500")).toBeVisible();

    // Record the payment: a real transaction is created and the schedule advances to next month.
    await row.getByRole("button", { name: "Record" }).click();
    await expect(page.getByText("Test gym membership recorded").first()).toBeVisible();
    await expect(row.getByText("Due today")).toBeHidden();
    await expect(row.getByText(/Next: /)).toBeVisible();

    // The recorded payment exists in the transaction ledger with the recurring tag.
    await gotoApp(page, "/app/transactions");
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("Test gym membership");
    await expect(page.getByText(/1 transaction match/)).toBeVisible();
    await expect(page.locator("table").getByText("৳1,500").first()).toBeVisible();

    // Pause and resume through the row menu.
    await gotoApp(page, "/app/recurring");
    const rowAgain = page.locator("li").filter({ hasText: "Test gym membership" });
    await page.getByRole("button", { name: "Actions for Test gym membership" }).click();
    await page.getByRole("menuitem", { name: "Pause" }).click();
    await expect(page.getByText("Test gym membership paused").first()).toBeVisible();
    await expect(rowAgain.getByText("Paused").first()).toBeVisible();
    await page.getByRole("button", { name: "Actions for Test gym membership" }).click();
    await page.getByRole("menuitem", { name: "Resume" }).click();
    await expect(page.getByText("Test gym membership resumed").first()).toBeVisible();

    expect(watcher.errors).toEqual([]);
  });

  test("savings goal progress follows contributions and completes at the target", async ({ page }) => {
    const watcher = watchForErrors(page);
    await gotoApp(page, "/app/goals?new=1");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Create savings goal" })).toBeVisible();
    await dialog.getByLabel("Goal name").fill("Playwright Holiday Fund");
    await dialog.getByLabel("Target amount").fill("10000");
    await dialog.getByLabel(/Monthly contribution/i).fill("2000");
    await dialog.getByRole("button", { name: "Create goal" }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText("Savings goal created").first()).toBeVisible();

    const card = () => page.locator('[data-slot="card"]').filter({ hasText: "Playwright Holiday Fund" }).filter({ has: page.getByRole("button", { name: "Add contribution" }) });
    await expect(card()).toBeVisible();
    await expect(card().getByText("0%").first()).toBeVisible();

    // First contribution: 4,000 of 10,000 = 40%.
    await card().getByRole("button", { name: "Add contribution" }).click();
    let contributionDialog = page.getByRole("dialog");
    await contributionDialog.getByLabel(/^Amount \(BDT\)/i).fill("4000");
    await contributionDialog.getByRole("button", { name: "Add contribution" }).click();
    await expect(contributionDialog).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText("Contribution added").first()).toBeVisible();
    await expect(card().getByText("40%").first()).toBeVisible();
    await expect(card().getByText(/৳4,000 of ৳10,000/)).toBeVisible();

    // Second contribution completes the goal.
    await card().getByRole("button", { name: "Add contribution" }).click();
    contributionDialog = page.getByRole("dialog");
    await contributionDialog.getByLabel(/^Amount \(BDT\)/i).fill("6000");
    await contributionDialog.getByRole("button", { name: "Add contribution" }).click();
    await expect(contributionDialog).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText(/reached its target/).first()).toBeVisible();
    await expect(card().getByText("Goal reached")).toBeVisible();
    await expect(card().getByText("100%").first()).toBeVisible();

    // Persists across reload and shows the contribution history.
    await page.reload();
    await expect(card().getByText("Goal reached")).toBeVisible();
    await card().getByRole("button", { name: /History \(2\)/ }).click();
    await expect(card().getByText("+৳6,000")).toBeVisible();
    await expect(card().getByText("+৳4,000")).toBeVisible();

    expect(watcher.errors).toEqual([]);
  });
});
