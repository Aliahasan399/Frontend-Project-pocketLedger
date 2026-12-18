import { expect, test } from "@playwright/test";
import { enterDemo, gotoApp, selectOption, watchForErrors } from "./helpers";

const STATEMENT_CSV = [
  "Transaction Date,Description,Merchant,Debit,Credit,Currency",
  '05/03/2026,"Playwright groceries",Shwapno,"1,250.00",,BDT',
  '06/03/2026,Playwright consulting,Client Co,,"8,500.00",BDT',
  '07/03/2026,Playwright order refund,Daraz,,300.00,BDT',
  "08/03/2026,Bad amount row,Corner Shop,abc,,BDT",
].join("\n");

test.describe("CSV import wizard", () => {
  test.beforeEach(async ({ page }) => {
    await enterDemo(page);
  });

  test("rejects non-CSV files with a clear message", async ({ page }) => {
    await gotoApp(page, "/app/transactions");
    await page.getByRole("button", { name: "Import CSV" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Import a bank CSV" })).toBeVisible();

    await dialog.locator('input[type="file"]').setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("not a csv"),
    });
    await expect(dialog.getByRole("alert")).toContainText("Choose a .csv file");
  });

  test("maps columns, refuses to guess ambiguous dates, imports atomically, and handles duplicates on re-import", async ({ page }) => {
    const watcher = watchForErrors(page);
    await gotoApp(page, "/app/transactions");
    await page.getByRole("button", { name: "Import CSV" }).first().click();
    const dialog = page.getByRole("dialog");

    // 1. Upload
    await dialog.locator('input[type="file"]').setInputFiles({
      name: "statement.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(STATEMENT_CSV, "utf8"),
    });

    // 2. Preview
    await expect(dialog.getByText("statement.csv").first()).toBeVisible();
    await expect(dialog.getByText("Data rows").locator("..").getByText("4", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Map columns" }).click();

    // 3. Mapping — dates 05/03/2026 are ambiguous between day-first and month-first.
    await expect(dialog.getByText(/could be 3 April or 4 March/i)).toBeVisible();
    const continueButton = dialog.getByRole("button", { name: "Check for duplicates" });
    await expect(continueButton).toBeDisabled();
    await selectOption(page, "Date format", "31/01/2026 (day/month/year)");
    await expect(continueButton).toBeEnabled();
    await continueButton.click();

    // 4. Review
    await expect(dialog.getByText("Valid rows").locator("..").getByText("3", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Invalid rows").locator("..").getByText("1", { exact: true })).toBeVisible();
    await expect(dialog.getByText(/cannot be imported/)).toBeVisible();
    await expect(dialog.getByText(/Row 5:/)).toBeVisible();
    const importButton = dialog.getByRole("button", { name: "Import 3 transactions" });
    await expect(importButton).toBeEnabled();
    await importButton.click();

    // 5. Result
    await expect(dialog.getByText("3 transactions imported")).toBeVisible();
    await expect(dialog.getByText("Skipped duplicates").locator("..").getByText("0", { exact: true })).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Download error report" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain("pocketledger-import-issues");
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).toBeHidden();

    // 6. Imported rows appear in the ledger with normalized values.
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("Playwright");
    await expect(page.getByText(/3 transactions match/)).toBeVisible();
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("Playwright groceries");
    await expect(page.locator("table").getByText("৳1,250").first()).toBeVisible();
    await expect(page.locator("table").getByText("05/03/2026").first()).toBeVisible();
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("Playwright order refund");
    await expect(page.locator("table").getByText("+৳300").first()).toBeVisible();
    await expect(page.locator("table").getByText("Refund").first()).toBeVisible();

    // 7. Re-import the same file: all three valid rows are flagged as duplicates.
    await page.getByRole("button", { name: "Import CSV" }).first().click();
    const second = page.getByRole("dialog");
    await second.locator('input[type="file"]').setInputFiles({
      name: "statement-again.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(STATEMENT_CSV, "utf8"),
    });
    await second.getByRole("button", { name: "Map columns" }).click();
    await selectOption(page, "Date format", "31/01/2026 (day/month/year)");
    await second.getByRole("button", { name: "Check for duplicates" }).click();

    await expect(second.getByText("Duplicates").locator("..").getByText("3", { exact: true })).toBeVisible();
    await expect(second.getByRole("button", { name: "Import 0 transactions" })).toBeDisabled();

    // Choose each one and include only the consulting credit (row 3).
    await second.getByRole("radio", { name: /Choose each one/ }).click();
    await second.getByRole("checkbox", { name: "Import row 3 anyway" }).click();
    await expect(second.getByRole("button", { name: "Import 1 transaction" })).toBeEnabled();
    await second.getByRole("button", { name: "Import 1 transaction" }).click();
    await expect(second.getByText("1 transaction imported")).toBeVisible();
    await second.getByRole("button", { name: "Done" }).click();
    await expect(second).toBeHidden();

    await page.getByRole("searchbox", { name: "Search transactions" }).fill("Playwright");
    await expect(page.getByText(/4 transactions match/)).toBeVisible();

    expect(watcher.errors).toEqual([]);
  });
});
