import Papa from "papaparse";
import { DomainError } from "@/lib/errors";
import { formatBytes } from "@/lib/utils";

export const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2 MB keeps parsing responsive in the browser.
export const MAX_CSV_ROWS = 5000;

export interface ParsedCsv {
  headers: string[];
  rows: Record<string, string>[];
  delimiter: string;
  errors: string[];
  warnings: string[];
}

/** Strips a UTF-8 byte-order mark that spreadsheet exports often prepend. */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Validates basic file constraints before reading the whole upload. */
export function validateCsvFile(file: Pick<File, "name" | "size" | "type">): void {
  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith(".csv") && file.type !== "text/csv" && file.type !== "application/vnd.ms-excel") {
    throw new DomainError("IMPORT_FAILED", "Choose a .csv file. Other spreadsheet formats are not supported.");
  }
  if (file.size === 0) throw new DomainError("IMPORT_FAILED", "That file is empty.");
  if (file.size > MAX_CSV_BYTES) {
    throw new DomainError(
      "IMPORT_FAILED",
      `That file is ${formatBytes(file.size)}. CSV imports are limited to ${formatBytes(MAX_CSV_BYTES)} for smooth browser performance.`,
    );
  }
}

export function readCsvFile(file: File): Promise<string> {
  validateCsvFile(file);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new DomainError("IMPORT_FAILED", "Your browser could not read that file. Try again."));
    reader.onload = () => {
      const text = stripBom(String(reader.result ?? ""));
      if (!text.trim()) reject(new DomainError("IMPORT_FAILED", "That file has no rows."));
      else resolve(text);
    };
    reader.readAsText(file, "utf-8");
  });
}

/**
 * Parses CSV text into header-indexed rows. Parsing never throws for malformed
 * rows; instead it returns collected errors and warnings so the wizard can
 * show exactly what went wrong at preview time.
 */
export function parseCsvText(text: string): ParsedCsv {
  const clean = stripBom(text);
  if (!clean.trim()) throw new DomainError("IMPORT_FAILED", "That file has no rows.");

  const result = Papa.parse<Record<string, string>>(clean, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (header) => header.trim(),
  });

  const headers = (result.meta.fields ?? []).filter((field) => field.trim().length > 0);
  const warnings: string[] = [];
  const errors: string[] = [];

  if (headers.length === 0) {
    throw new DomainError("IMPORT_FAILED", "No column headers were found on the first row.");
  }
  if (headers.length < 2) {
    warnings.push("Only one column was detected. Check that the file is comma or semicolon separated.");
  }
  const hasBlankHeader = (result.meta.fields ?? []).some((field) => !field.trim());
  if (hasBlankHeader) warnings.push("Some columns have no header name; those columns will be ignored.");

  for (const row of result.errors) {
    const excerpt = row.row !== undefined ? `Row ${row.row + 2}: ` : "";
    errors.push(`${excerpt}${row.message}`);
  }

  const rows: Record<string, string>[] = [];
  for (const raw of result.data) {
    const row: Record<string, string> = {};
    let hasValue = false;
    for (const header of headers) {
      const value = typeof raw[header] === "string" ? raw[header].trim() : "";
      row[header] = value;
      if (value !== "") hasValue = true;
    }
    if (hasValue) rows.push(row);
  }

  if (rows.length === 0) errors.push("The file contains headers but no data rows.");
  if (rows.length > MAX_CSV_ROWS) {
    throw new DomainError(
      "IMPORT_FAILED",
      `This file has ${rows.length.toLocaleString()} rows. Imports are limited to ${MAX_CSV_ROWS.toLocaleString()} rows at a time.`,
    );
  }

  const seen = new Set<string>();
  for (const header of headers) {
    if (seen.has(header)) warnings.push(`Duplicate header “${header}” detected; the later column is used.`);
    seen.add(header);
  }

  return {
    headers,
    rows,
    delimiter: result.meta.delimiter || ",",
    errors,
    warnings,
  };
}
