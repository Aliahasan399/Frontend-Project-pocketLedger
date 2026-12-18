import { describe, expect, it } from "vitest";
import { errorReportToCsv, transactionsToCsv, buildMonthlySummary } from "@/lib/csv/export";
import { suggestMapping, validateMapping } from "@/lib/csv/mapping";
import {
  buildImportTransactions,
  CSV_DATE_FORMATS,
  detectDateFormat,
  detectDuplicates,
  normalizeRows,
  parseCsvDate,
  type NormalizedRow,
} from "@/lib/csv/normalize";
import { parseCsvText } from "@/lib/csv/parse";
import { createConversionContext } from "@/lib/calculations/currency";
import { makeAccount, makeCategory, makeTransaction } from "@/test/fixtures";

const CATEGORIES = [
  makeCategory({ id: "cat-food", name: "Food & Dining", type: "expense" }),
  makeCategory({ id: "cat-groceries", name: "Groceries", type: "expense" }),
  makeCategory({ id: "cat-shopping", name: "Shopping", type: "expense" }),
  makeCategory({ id: "cat-salary", name: "Salary", type: "income" }),
];

describe("CSV parsing", () => {
  it("parses headers and quoted values, stripping BOMs and blank lines", () => {
    const text = '\ufeff"Transaction Date","Description","Amount"\r\n\r\n2026-01-05,"Lunch, with team","-450.50"\r\n2026-01-06,Coffee,120\r\n';
    const parsed = parseCsvText(text);
    expect(parsed.headers).toEqual(["Transaction Date", "Description", "Amount"]);
    expect(parsed.rows).toEqual([
      { "Transaction Date": "2026-01-05", Description: "Lunch, with team", Amount: "-450.50" },
      { "Transaction Date": "2026-01-06", Description: "Coffee", Amount: "120" },
    ]);
    expect(parsed.delimiter).toBe(",");
    expect(parsed.errors).toEqual([]);
  });

  it("detects semicolon-separated exports", () => {
    const parsed = parseCsvText("Date;Narration;Amount\n05/01/2026;Bus fare;50\n");
    expect(parsed.delimiter).toBe(";");
    expect(parsed.rows[0]).toEqual({ Date: "05/01/2026", Narration: "Bus fare", Amount: "50" });
  });

  it("trims header whitespace", () => {
    const parsed = parseCsvText(" Date , Amount \n2026-01-01,100\n");
    expect(parsed.headers).toEqual(["Date", "Amount"]);
  });

  it("rejects empty files", () => {
    expect(() => parseCsvText("   \n  ")).toThrow(/no rows/i);
  });
});

describe("column mapping suggestions", () => {
  it("maps common bank export headers", () => {
    const mapping = suggestMapping(["Transaction Date", "Description", "Merchant", "Debit", "Credit", "Currency"]);
    expect(mapping).toEqual({
      date: "Transaction Date",
      description: "Description",
      merchant: "Merchant",
      debit: "Debit",
      credit: "Credit",
      currency: "Currency",
    });
    expect(validateMapping(mapping)).toBeNull();
  });

  it("maps a signed amount layout without confusing debit cards", () => {
    const mapping = suggestMapping(["Date", "Narration", "Amount", "Category", "Debit/Credit Card Number"]);
    expect(mapping.date).toBe("Date");
    expect(mapping.description).toBe("Narration");
    expect(mapping.amount).toBe("Amount");
    expect(mapping.category).toBe("Category");
    expect(mapping.debit).toBeUndefined();
    expect(mapping.credit).toBeUndefined();
  });

  it("reports incomplete or conflicting mappings", () => {
    expect(validateMapping({})).toMatch(/Date/);
    expect(validateMapping({ date: "Date" })).toMatch(/Description/);
    expect(validateMapping({ date: "Date", description: "D" })).toMatch(/Amount/);
    expect(validateMapping({ date: "Date", description: "D", amount: "A", debit: "B" })).toMatch(/not both/);
    expect(validateMapping({ date: "Date", description: "D", debit: "B", credit: "C" })).toBeNull();
  });
});

describe("date detection and strict parsing", () => {
  it("parses valid dates and rejects impossible ones", () => {
    expect(parseCsvDate("2026-01-31", "yyyy-MM-dd")).toBe("2026-01-31");
    expect(parseCsvDate("31/01/2026", "dd/MM/yyyy")).toBe("2026-01-31");
    expect(parseCsvDate("01/31/2026", "MM/dd/yyyy")).toBe("2026-01-31");
    expect(parseCsvDate("5 Jan 2026", "dd MMM yyyy")).toBe("2026-01-05");
    expect(parseCsvDate("Jan 5, 2026", "MMM d, yyyy")).toBe("2026-01-05");
    expect(parseCsvDate("31/02/2026", "dd/MM/yyyy")).toBeNull();
    expect(parseCsvDate("31/01/2026", "MM/dd/yyyy")).toBeNull();
    expect(parseCsvDate("2026-13-01", "yyyy-MM-dd")).toBeNull();
    expect(parseCsvDate("", "yyyy-MM-dd")).toBeNull();
  });

  it("auto-detects an unambiguous format", () => {
    expect(detectDateFormat(["31/01/2026", "05/02/2026"])).toMatchObject({
      ambiguous: false,
      recommended: "dd/MM/yyyy",
    });
    expect(detectDateFormat(["2026-01-31", "2026-02-05"])).toMatchObject({
      ambiguous: false,
      recommended: "yyyy-MM-dd",
    });
  });

  it("refuses to guess when day-first and month-first both fit", () => {
    const detection = detectDateFormat(["03/04/2026", "05/06/2026"]);
    expect(detection.ambiguous).toBe(true);
    expect(detection.recommended).toBeNull();
    expect(detection.candidates).toEqual(expect.arrayContaining(["dd/MM/yyyy", "MM/dd/yyyy"]));
  });

  it("returns no candidates for unsupported date text", () => {
    expect(detectDateFormat(["2026.01.31", "yesterday"])).toEqual({ candidates: [], ambiguous: false, recommended: null });
    expect(CSV_DATE_FORMATS.length).toBeGreaterThanOrEqual(6);
  });
});

describe("row normalization", () => {
  const options = { dateFormat: "dd/MM/yyyy" as const, defaultCurrency: "BDT" as const, existingCategories: CATEGORIES };

  it("normalizes debit/credit exports with symbols and refunds", () => {
    const csv = [
      "Date,Description,Debit,Credit,Category,Currency",
      '05/01/2026,"Lunch, team","৳1,250.50",,Food & Dining,BDT',
      '06/01/2026,Groceries,"2,400.00",,Groceries,',
      '07/01/2026,Client payment,,"15,000.00",Unknown Category,usd',
      '08/01/2026,Order refund,,900.00,Shopping,BDT',
    ].join("\n");
    const parsed = parseCsvText(csv);
    const rows = normalizeRows(parsed.rows, { date: "Date", description: "Description", debit: "Debit", credit: "Credit", category: "Category", currency: "Currency" }, options);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({
      rowNumber: 2,
      date: "2026-01-05",
      type: "expense",
      amountMinor: 125_050,
      categoryId: "cat-food",
      currency: "BDT",
      errors: [],
    });
    expect(rows[1].categoryId).toBe("cat-groceries");
    expect(rows[2]).toMatchObject({ type: "income", amountMinor: 1_500_000, currency: "USD", categoryId: null, errors: [] });
    expect(rows[3]).toMatchObject({ type: "refund", amountMinor: 90_000, categoryId: "cat-shopping", errors: [] });
  });

  it("treats signed amounts as negative = expense and positive = income", () => {
    const rows = normalizeRows(
      [
        { Date: "2026-01-05", Details: "Coffee", Amount: "-320.00" },
        { Date: "2026-01-06", Details: "Salary", Amount: "85000" },
      ],
      { date: "Date", description: "Details", amount: "Amount" },
      { ...options, dateFormat: "yyyy-MM-dd" },
    );
    expect(rows[0]).toMatchObject({ type: "expense", amountMinor: 32_000, errors: [] });
    expect(rows[1]).toMatchObject({ type: "income", amountMinor: 8_500_000, errors: [] });
  });

  it("collects helpful validation messages per row", () => {
    const rows = normalizeRows(
      [
        { Date: "31/02/2026", Details: "Bad date", Amount: "-100" },
        { Date: "", Details: "", Amount: "" },
        { Date: "05/01/2026", Details: "Zero", Amount: "0" },
        { Date: "05/01/2026", Details: "Odd currency", Amount: "-100", Currency: "XYZ" },
        { Date: "05/01/2026", Details: "Bad number", Amount: "twelve" },
      ],
      { date: "Date", description: "Details", amount: "Amount", currency: "Currency" },
      options,
    );
    expect(rows[0].errors.join(" ")).toMatch(/does not match/);
    expect(rows[1].errors).toEqual(expect.arrayContaining([expect.stringMatching(/Date is missing/), expect.stringMatching(/Description is missing/), expect.stringMatching(/Amount is missing/)]));
    expect(rows[2].errors.join(" ")).toMatch(/zero/i);
    expect(rows[3].errors.join(" ")).toMatch(/XYZ/);
    expect(rows[4].errors.join(" ")).toMatch(/not a number/);
  });

  it("rejects rows where both debit and credit are filled", () => {
    const rows = normalizeRows(
      [{ Date: "05/01/2026", Details: "Both", Debit: "100", Credit: "100" }],
      { date: "Date", description: "Details", debit: "Debit", credit: "Credit" },
      options,
    );
    expect(rows[0].errors.join(" ")).toMatch(/Both debit and credit/);
  });
});

describe("duplicate detection and import selection", () => {
  const options = { dateFormat: "yyyy-MM-dd" as const, defaultCurrency: "BDT" as const, existingCategories: CATEGORIES };
  const rows: NormalizedRow[] = normalizeRows(
    [
      { Date: "2026-01-05", Details: "Lunch, team", Amount: "-500" },
      { Date: "2026-01-05", Details: "Lunch team", Amount: "-500" },
      { Date: "2026-01-06", Details: "Groceries", Amount: "-2400" },
      { Date: "2026-01-07", Details: "Broken", Amount: "" },
    ],
    { date: "Date", description: "Details", amount: "Amount" },
    options,
  );
  const existing = [
    makeTransaction({
      id: "txn-existing",
      description: "Groceries",
      merchant: "Groceries",
      amountMinor: 240_000,
      type: "expense",
      date: "2026-01-06",
      accountId: "acc-import",
    }),
    makeTransaction({
      id: "txn-other-account",
      description: "Groceries",
      merchant: "Groceries",
      amountMinor: 240_000,
      type: "expense",
      date: "2026-01-06",
      accountId: "acc-other",
    }),
  ];

  it("flags existing and in-file duplicates and ignores other accounts", () => {
    const flags = detectDuplicates(rows, existing, "acc-import");
    expect(flags).toHaveLength(2);
    // Rows arrive in file order: row 3 repeats row 2, row 4 matches an existing transaction.
    expect(flags[0]).toMatchObject({ rowNumber: 3, kind: "in-file", message: expect.stringContaining("row 2") });
    expect(flags[1]).toMatchObject({ rowNumber: 4, kind: "existing" });
  });

  it("skips duplicates, imports all, or imports only reviewed rows", () => {
    const flags = detectDuplicates(rows, existing, "acc-import");
    const base = { accountId: "acc-import", batchId: "imp_test", timestamp: "2026-01-10T00:00:00.000Z" };

    const skip = buildImportTransactions(rows, flags, { ...base, strategy: "skip" });
    expect(skip.transactions).toHaveLength(1);
    expect(skip.skippedDuplicates).toBe(2);
    expect(skip.invalidRows).toHaveLength(1);

    const all = buildImportTransactions(rows, flags, { ...base, strategy: "import-all" });
    expect(all.transactions).toHaveLength(3);
    expect(all.skippedDuplicates).toBe(0);
    expect(all.transactions[0]).toMatchObject({ source: "import", tags: ["imported"], categoryId: null, accountId: "acc-import" });

    const review = buildImportTransactions(rows, flags, {
      ...base,
      strategy: "review",
      selection: { includeRowNumbers: new Set([4]) },
    });
    expect(review.transactions).toHaveLength(2);
    expect(review.skippedDuplicates).toBe(1);
  });

  it("builds an error report CSV", () => {
    const flags = detectDuplicates(rows, existing, "acc-import");
    const invalid = rows.filter((row) => row.errors.length > 0);
    const report = errorReportToCsv([
      ...invalid.map((row) => ({ rowNumber: row.rowNumber, message: row.errors.join(" "), raw: row.raw })),
      { rowNumber: 3, message: flags[0].message, raw: {} },
    ]);
    expect(report).toContain("Row,Issue");
    expect(report).toContain("Amount is missing");
  });
});

describe("CSV export", () => {
  const account = makeAccount({ id: "acc-1", name: "Demo Checking" });
  const savings = makeAccount({ id: "acc-2", name: "Savings" });
  const lookups = {
    categoriesById: new Map(CATEGORIES.map((category) => [category.id, category])),
    accountsById: new Map([
      [account.id, account],
      [savings.id, savings],
    ]),
  };

  it("writes signed amounts so exports can be re-imported", () => {
    const csv = transactionsToCsv(
      [
        makeTransaction({ id: "t1", description: "Lunch", categoryId: "cat-food", amountMinor: 45_000, accountId: "acc-1", date: "2026-01-05" }),
        makeTransaction({ id: "t2", description: "Salary", type: "income", categoryId: "cat-salary", amountMinor: 8_500_000, accountId: "acc-1", date: "2026-01-01" }),
        makeTransaction({ id: "t3", description: "Refund", type: "refund", categoryId: "cat-shopping", amountMinor: 12_000, accountId: "acc-1", date: "2026-01-07" }),
        makeTransaction({ id: "t4", description: "Move", type: "transfer", categoryId: null, amountMinor: 1_000_000, accountId: "acc-1", transferAccountId: "acc-2", date: "2026-01-08" }),
      ],
      lookups,
    );
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("Date,Type,Description,Merchant,Category,Account,Amount,Currency,Tags,Notes,Source");
    expect(lines[1]).toContain("Food & Dining");
    expect(lines[1]).toContain("-450.00");
    expect(lines[2]).toContain("85000.00");
    expect(lines[3]).toContain("120.00");
    expect(lines[4]).toContain("Demo Checking → Savings");
  });

  it("summarises income and net expenses by month", () => {
    const context = createConversionContext([], "BDT");
    const rows = buildMonthlySummary(
      [
        makeTransaction({ date: "2026-01-05", type: "income", amountMinor: 1_000_000 }),
        makeTransaction({ date: "2026-01-06", type: "expense", amountMinor: 300_000 }),
        makeTransaction({ date: "2026-01-07", type: "refund", amountMinor: 50_000 }),
        makeTransaction({ date: "2026-01-08", type: "transfer", amountMinor: 999_999 }),
        makeTransaction({ date: "2026-02-01", type: "expense", amountMinor: 100_000 }),
        makeTransaction({ date: "2025-12-01", type: "expense", amountMinor: 100_000 }),
      ],
      { start: "2026-01-01", end: "2026-02-28" },
      context,
    );
    expect(rows).toEqual([
      { month: "2026-01", incomeMinor: 1_000_000, expensesMinor: 250_000, netMinor: 750_000 },
      { month: "2026-02", incomeMinor: 0, expensesMinor: 100_000, netMinor: -100_000 },
    ]);
  });
});
