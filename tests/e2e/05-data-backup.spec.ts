import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { addTransaction, enterDemo, gotoApp, watchForErrors } from "./helpers";

test.describe("data persistence and backups", () => {
  test("data survives reloads and a JSON backup can be exported, validated, and restored", async ({ page }) => {
    const watcher = watchForErrors(page);
    await enterDemo(page);

    // Create a marker transaction that we can look for after restoring.
    await gotoApp(page, "/app/transactions");
    await addTransaction(page, { amount: "777", description: "Backup marker expense", category: "Food & Dining" });
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("Backup marker expense");
    await expect(page.locator("table").getByRole("button", { name: /^Backup marker expense/ })).toBeVisible();

    // Reload: IndexedDB persists it.
    await page.reload();
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("Backup marker expense");
    await expect(page.locator("table").getByText("৳777").first()).toBeVisible();

    // Export a JSON backup from Settings → Data.
    await gotoApp(page, "/app/settings?tab=data");
    await expect(page.getByText("Backup & restore").first()).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export backup" }).click();
    const download = await downloadPromise;
    const backupPath = path.join(os.tmpdir(), `pocketledger-e2e-${Date.now()}.json`);
    await download.saveAs(backupPath);
    expect(download.suggestedFilename()).toMatch(/^pocketledger-backup-\d{4}-\d{2}-\d{2}\.json$/);

    const backup = JSON.parse(fs.readFileSync(backupPath, "utf8")) as {
      app: string;
      version: number;
      data: { transactions: { description: string; amountMinor: number }[]; budgets: unknown[]; accounts: unknown[] };
    };
    expect(backup.app).toBe("pocketledger");
    expect(backup.version).toBe(1);
    expect(backup.data.transactions.some((tx) => tx.description === "Backup marker expense" && tx.amountMinor === 77700)).toBe(true);
    expect(backup.data.accounts.length).toBeGreaterThanOrEqual(3);
    expect(backup.data.budgets.length).toBeGreaterThanOrEqual(3);

    // Malformed files are rejected before touching any data.
    const jsonInput = page.locator('input[type="file"][accept*="json"]');
    await jsonInput.setInputFiles({ name: "broken.json", mimeType: "application/json", buffer: Buffer.from('{"hello":"world"}') });
    await expect(page.getByText(/This backup file is not valid/i).first()).toBeVisible();
    await jsonInput.setInputFiles({ name: "not-json.json", mimeType: "application/json", buffer: Buffer.from("definitely not json") });
    await expect(page.getByText(/not valid JSON/i).first()).toBeVisible();

    // Delete the marker transaction, then restore the backup file.
    await gotoApp(page, "/app/transactions");
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("Backup marker expense");
    await page.getByRole("button", { name: "Actions for Backup marker expense" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(page.getByText("Transaction deleted").first()).toBeVisible();
    await expect(page.getByText("No transactions match these filters")).toBeVisible();

    await gotoApp(page, "/app/settings?tab=data");
    await page.locator('input[type="file"][accept*="json"]').setInputFiles(backupPath);
    const confirm = page.getByRole("alertdialog");
    await expect(confirm.getByRole("heading", { name: /Restore from pocketledger-e2e-/ })).toBeVisible();
    await expect(confirm.getByText(/contains \d+ accounts, \d+ transactions/)).toBeVisible();
    await confirm.getByRole("button", { name: "Replace with this backup" }).click();
    await expect(page.getByText("Backup restored").first()).toBeVisible({ timeout: 20_000 });

    // The deleted transaction is back and totals are consistent again.
    await gotoApp(page, "/app/transactions");
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("Backup marker expense");
    await expect(page.locator("table").getByText("৳777").first()).toBeVisible();

    fs.rmSync(backupPath, { force: true });
    expect(watcher.errors).toEqual([]);
  });
});
