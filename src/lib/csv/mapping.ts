export const CSV_FIELD_TARGETS = [
  "date",
  "description",
  "merchant",
  "amount",
  "debit",
  "credit",
  "category",
  "account",
  "currency",
] as const;

export type CsvFieldTarget = (typeof CSV_FIELD_TARGETS)[number];

export type ColumnMapping = Partial<Record<CsvFieldTarget, string>>;

export const CSV_FIELD_LABELS: Record<CsvFieldTarget, { label: string; hint: string; required?: boolean }> = {
  date: { label: "Date", hint: "When the transaction happened", required: true },
  description: { label: "Description", hint: "What the transaction was for", required: true },
  merchant: { label: "Merchant / payee", hint: "Who was paid (optional)" },
  amount: { label: "Amount", hint: "A single signed column: negative = expense, positive = income" },
  debit: { label: "Debit (money out)", hint: "Alternative to a signed amount column" },
  credit: { label: "Credit (money in)", hint: "Alternative to a signed amount column" },
  category: { label: "Category", hint: "Matched to your categories by name (optional)" },
  account: { label: "Account", hint: "Shown on the transaction; import still targets the account you pick" },
  currency: { label: "Currency", hint: "3-letter code such as BDT or USD (optional)" },
};

/** Lower-case, strip punctuation so "Transaction Date" matches "transactiondate". */
function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

interface FieldRule {
  target: CsvFieldTarget;
  exact?: string[];
  includes?: string[];
  excludes?: string[];
}

// Order matters: more specific targets claim their column before broader ones.
const FIELD_RULES: FieldRule[] = [
  {
    target: "date",
    exact: ["date", "transactiondate", "transdate", "postingdate", "valuedate", "bookingdate", "datetime"],
    includes: ["date"],
  },
  {
    target: "debit",
    exact: ["debit", "withdrawal", "withdrawals", "dr", "moneyout", "outflow"],
    includes: ["debit", "withdraw", "outflow", "moneyout"],
    excludes: ["date", "balance", "description", "narration", "card", "number"],
  },
  {
    target: "credit",
    exact: ["credit", "deposit", "deposits", "cr", "moneyin", "inflow"],
    includes: ["credit", "deposit", "inflow", "moneyin"],
    excludes: ["date", "balance", "description", "narration", "card", "number"],
  },
  {
    target: "amount",
    exact: ["amount", "value", "transactionamount", "amt"],
    includes: ["amount", "amt"],
    excludes: ["debit", "credit", "balance", "fee"],
  },
  { target: "category", exact: ["category", "categories", "type", "transactiontype"], includes: ["category"] },
  {
    target: "merchant",
    exact: ["merchant", "payee", "vendor", "beneficiary", "counterparty", "name"],
    includes: ["merchant", "payee", "vendor", "beneficiary"],
  },
  {
    target: "description",
    exact: ["description", "narration", "details", "particulars", "memo", "remarks", "note", "notes", "transactiondetails", "reference"],
    includes: ["description", "narration", "particular", "detail", "remark", "memo"],
  },
  {
    target: "account",
    exact: ["account", "accountname", "accountnumber", "card", "source"],
    includes: ["account", "card"],
    excludes: ["date", "amount", "type"],
  },
  { target: "currency", exact: ["currency", "ccy", "curr"], includes: ["currency"] },
];

/**
 * Suggests a mapping from headers to PocketLedger fields. Each header is used
 * at most once and every suggestion is only a starting point the user can
 * override in the wizard.
 */
export function suggestMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const used = new Set<string>();

  for (const rule of FIELD_RULES) {
    if (mapping[rule.target]) continue;
    const normalized = headers
      .filter((header) => !used.has(header))
      .map((header) => ({ header, key: normalizeHeader(header) }));

    let match = normalized.find((item) => rule.exact?.includes(item.key));
    if (!match) {
      match = normalized.find(
        (item) =>
          rule.includes?.some((token) => item.key.includes(token)) &&
          !rule.excludes?.some((token) => item.key.includes(token)),
      );
    }
    if (match) {
      mapping[rule.target] = match.header;
      used.add(match.header);
    }
  }
  return mapping;
}

/** A mapping is complete when a date, a wording field, and one amount path exist. */
export function validateMapping(mapping: ColumnMapping): string | null {
  if (!mapping.date) return "Map the Date column to continue.";
  if (!mapping.description && !mapping.merchant) return "Map a Description (or Merchant) column to continue.";
  if (!mapping.amount && !mapping.debit && !mapping.credit) {
    return "Map either an Amount column or Debit/Credit columns to continue.";
  }
  if (mapping.amount && (mapping.debit || mapping.credit)) {
    return "Use either the signed Amount column or Debit/Credit columns, not both.";
  }
  return null;
}

/** Sample CSV content used by the wizard's "Download sample statement" link. */
export const SAMPLE_BANK_CSV = `Transaction Date,Description,Merchant,Debit,Credit,Currency
18/08/2026,Weekly groceries,Shwapno,2450.00,,BDT
19/08/2026,Ride to office,Uber,320.00,,BDT
20/08/2026,Client payment,Northwind Studio,,25000.00,BDT
21/08/2026,Monthly salary,Acme Textiles Ltd,,85000.00,BDT
22/08/2026,Returned order refund,Daraz,,1200.00,BDT
23/08/2026,Coffee beans,North End Coffee Roasters,780.00,,BDT
24/08/2026,Debit card fee,City Bank,150.00,,BDT`;
