import { expect, test } from "@playwright/test";
import { addTransaction, enterDemo, gotoApp, watchForErrors } from "./helpers";

test.describe("transaction management", () => {
  test.beforeEach(async ({ page }) => {
    await enterDemo(page);
  });

  test("add, duplicate warning, edit, reload persistence, and delete with undo", async ({ page }) => {
    const watcher = watchForErrors(page);
    await gotoApp(page, "/app/transactions");
    await expect(page.getByRole("heading", { name: "Transactions", level: 1 })).toBeVisible();

    // Add an expense
    await addTransaction(page, {
      amount: "1234",
      description: "Playwright test lunch",
      merchant: "Test Cafe",
      category: "Food & Dining",
    });
    await expect(page.getByText("Transaction added").first()).toBeVisible();

    const search = page.getByRole("searchbox", { name: "Search transactions" });
    await search.fill("Playwright test lunch");
    await expect(page.locator("table").getByRole("button", { name: /^Playwright test lunch/ })).toBeVisible();
    await expect(page.locator("table").getByText("৳1,234").first()).toBeVisible();
    await expect(page.getByText(/1 transaction match/)).toBeVisible();

    // Subtle duplicate: open the form again with identical values and let it warn
    await page.getByRole("button", { name: /^Add transaction$/ }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/amount \(/i).fill("1234");
    await dialog.getByLabel(/^description$/i).fill("Playwright test lunch");
    await dialog.getByLabel(/merchant \/ payee/i).fill("Test Cafe");
    await dialog.getByRole("combobox", { name: /^category$/i }).click();
    await page.getByRole("option", { name: "Food & Dining", exact: true }).click();
    await dialog.getByRole("button", { name: /^Add transaction$/ }).click();
    await expect(dialog.getByRole("alert").filter({ hasText: "This looks like a duplicate" })).toBeVisible();
    await dialog.getByRole("button", { name: "Go back and edit" }).click();
    await expect(dialog.getByText("This looks like a duplicate")).toBeHidden();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/1 transaction match/)).toBeVisible();

    // Edit the amount
    await page.locator("table").getByRole("button", { name: /^Playwright test lunch/ }).click();
    const editDialog = page.getByRole("dialog");
    await expect(editDialog.getByRole("heading", { name: "Edit transaction" })).toBeVisible();
    await editDialog.getByLabel(/amount \(/i).fill("1500");
    await editDialog.getByRole("button", { name: "Save changes" }).click();
    await expect(editDialog).toBeHidden();
    await expect(page.getByText("Transaction updated").first()).toBeVisible();
    await expect(page.locator("table").getByText("৳1,500").first()).toBeVisible();

    // Persistence across reload
    await page.reload();
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("Playwright test lunch");
    await expect(page.locator("table").getByText("৳1,500").first()).toBeVisible();

    // Delete and undo from the toast
    await page.getByRole("button", { name: "Actions for Playwright test lunch" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(page.getByText("Transaction deleted").first()).toBeVisible();
    await expect(page.getByText("No transactions match these filters")).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.locator("table").getByRole("button", { name: /^Playwright test lunch/ })).toBeVisible();

    expect(watcher.errors).toEqual([]);
  });

  test("quick expense records a categorized purchase from the header menu", async ({ page }) => {
    const watcher = watchForErrors(page);
    await gotoApp(page, "/app");

    await page.getByRole("button", { name: "Quick actions" }).click();
    await page.getByRole("menuitem", { name: "Quick expense" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Quick expense").first()).toBeVisible();
    await dialog.getByLabel(/^Amount \(/i).fill("250");
    await dialog.getByLabel(/What was it for/i).fill("Lunch at the cafeteria");
    await dialog.getByRole("button", { name: "Food & Dining" }).click();
    await dialog.getByRole("button", { name: "Save expense" }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText("Expense added").first()).toBeVisible();

    await gotoApp(page, "/app/transactions");
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("Lunch at the cafeteria");
    await expect(page.locator("table").getByRole("button", { name: /^Lunch at the cafeteria/ })).toBeVisible();
    expect(watcher.errors).toEqual([]);
  });

  test("dashboard totals update after recording an expense", async ({ page }) => {
    const watcher = watchForErrors(page);
    await gotoApp(page, "/app");
    const expensesBefore = await page.getByTestId("stat-expenses").innerText();
    const netBefore = await page.getByTestId("stat-net").innerText();

    await addTransaction(page, { amount: "500", description: "Dashboard total check", category: "Food & Dining" });
    await expect(page.getByTestId("stat-expenses")).not.toHaveText(expensesBefore);
    await expect(page.getByTestId("stat-net")).not.toHaveText(netBefore);
    expect(watcher.errors).toEqual([]);
  });

  test("transfers move money between accounts without changing income or expenses", async ({ page }) => {
    const watcher = watchForErrors(page);
    await gotoApp(page, "/app");
    const incomeBefore = await page.getByTestId("stat-income").innerText();
    const expensesBefore = await page.getByTestId("stat-expenses").innerText();
    const netBefore = await page.getByTestId("stat-net").innerText();
    const totalBefore = await page.getByTestId("stat-total-balance").innerText();

    await page.getByRole("button", { name: /^Add transaction$/ }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("radio", { name: "Transfer" }).click();
    await dialog.getByLabel(/amount \(/i).fill("2500");
    await dialog.getByLabel(/^description$/i).fill("Playwright savings move");
    await dialog.getByRole("combobox", { name: /^from account$/i }).click();
    await page.getByRole("option", { name: /City Bank · Demo Checking/ }).click();
    await dialog.getByRole("combobox", { name: /^to account$/i }).click();
    await page.getByRole("option", { name: /High-Yield Savings/ }).click();
    await dialog.getByRole("button", { name: /Record transfer/i }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText("Transaction added").first()).toBeVisible();

    // Same-currency transfer: income, expenses, net and total balance stay unchanged.
    await expect(page.getByTestId("stat-income")).toHaveText(incomeBefore);
    await expect(page.getByTestId("stat-expenses")).toHaveText(expensesBefore);
    await expect(page.getByTestId("stat-net")).toHaveText(netBefore);
    await expect(page.getByTestId("stat-total-balance")).toHaveText(totalBefore);
    expect(watcher.errors).toEqual([]);
  });
});
