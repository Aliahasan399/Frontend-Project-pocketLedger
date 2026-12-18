import { expect, type Page } from "@playwright/test";

/** Collects uncaught page errors and console errors for a test. */
export function watchForErrors(page: Page): { errors: string[] } {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  return { errors };
}

/** First visit → onboarding → "Skip setup and explore the demo" → dashboard with the salaried scenario. */
export async function enterDemo(page: Page): Promise<void> {
  await page.goto("/app");
  await page.waitForURL("**/onboarding", { timeout: 30_000 });
  await page.getByRole("button", { name: /skip setup and explore the demo/i }).click();
  await page.waitForURL(/\/app$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Good (morning|afternoon|evening)/);
}

/** Navigates with the Next.js App Router and waits for client rendering to settle. */
export async function gotoApp(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator("main#main-content")).toBeVisible();
}

/** Asserts the page does not scroll horizontally at the current viewport. */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return { scrollWidth: doc.scrollWidth, innerWidth: window.innerWidth };
  });
  expect(overflow.scrollWidth, `horizontal overflow: scrollWidth ${overflow.scrollWidth} > viewport ${overflow.innerWidth}`).toBeLessThanOrEqual(overflow.innerWidth + 1);
}

/** Picks an option from a shadcn/radix Select by its accessible trigger label. */
export async function selectOption(page: Page, triggerLabel: string | RegExp, optionName: string | RegExp): Promise<void> {
  await page.getByRole("combobox", { name: triggerLabel }).click();
  await page.getByRole("option", { name: optionName }).click();
}

/** Adds a transaction through the global Add transaction dialog. */
export async function addTransaction(
  page: Page,
  options: { type?: "Expense" | "Income" | "Transfer" | "Refund"; amount: string; description: string; merchant?: string; category?: string },
): Promise<void> {
  await page.getByRole("button", { name: /^add transaction$/i }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  if (options.type) await dialog.getByRole("radio", { name: options.type }).click();
  await dialog.getByLabel(/amount \(/i).fill(options.amount);
  await dialog.getByLabel(/^description$/i).fill(options.description);
  if (options.merchant) await dialog.getByLabel(/merchant \/ payee/i).fill(options.merchant);
  if (options.category) {
    await dialog.getByRole("combobox", { name: /^category$/i }).click();
    await page.getByRole("option", { name: options.category, exact: true }).click();
  }
  await dialog.getByRole("button", { name: /add transaction|record transfer/i }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
}
