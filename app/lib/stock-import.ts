// The browser's half of a Stock import (spec #76, ADR 0007): pasted codes or CSV text to the body of
// `POST /stock-import`, and the limits the browser, the Worker's body check, the route and the zod schema share. Pure.
import type { StockImportInput, StockImportRow } from "./schemas";

export const STOCK_IMPORT_MODES = ["add", "set"] as const;
export type StockImportMode = (typeof STOCK_IMPORT_MODES)[number];

export const STOCK_IMPORT_MAX_ROWS = 5000;
// As long as an Item's own code and brand. The server puts the brand on every row, so an unlimited one would let one
// small request ask for gigabytes.
export const STOCK_IMPORT_MAX_CODE = 64;
export const STOCK_IMPORT_MAX_BRAND = 200;
/** The body limit of `POST /stock-import`: 5 000 rows of about 52 bytes each (decision 10). */
export const STOCK_IMPORT_MAX_BYTES = 256 * 1024;
/** A chosen file larger than this is not read: 5 000 rows with a few extra columns are far smaller. */
export const STOCK_IMPORT_MAX_FILE_BYTES = 2 * 1024 * 1024;

export type StockListOptions = {
  format: "paste" | "csv";
  mode: StockImportMode;
  /** The brand of the whole import; blank for none. Not used when a CSV has a brand column. */
  brand?: string;
  /** Paste only: the quantity of every row; blank for one package. */
  quantity?: string;
};

/** Why a list is refused in the browser, before anything is sent. */
export type StockListError = "unreadable" | "empty" | "too_many_rows" | "too_large" | "code_too_long" | "brand_too_long";
export type StockList = { input: StockImportInput; brandColumn: boolean } | { error: StockListError };

type Rows = { rows: StockImportRow[]; brandColumn: boolean } | { error: StockListError };

const DECIMAL = /^-?(\d+([.,]\d+)?|[.,]\d+)$/;

/** "2,5" and "2.5" are 2.5. Anything that is not a plain decimal number is null, which the server calls a bad quantity. */
function readQuantity(text: string): number | null {
  const value = text.trim();
  if (!DECIMAL.test(value)) return null;
  const n = Number(value.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** One code per line, each with the same quantity. */
function readPaste(text: string, quantity: string | undefined): Rows {
  const each = quantity?.trim() ? readQuantity(quantity) : "pack";
  const rows: StockImportRow[] = text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((code) => [code, each]);
  return { rows, brandColumn: false };
}

/** Tab, else semicolon, else comma: whichever the first line has outside quotes. A Polish spreadsheet writes semicolons. */
function delimiterOf(text: string) {
  const first = (text.trimStart().split(/[\r\n]/)[0] ?? "").replace(/"(?:[^"]|"")*"/g, "");
  return first.includes("\t") ? "\t" : first.includes(";") ? ";" : ",";
}

/** The cells of a CSV (RFC 4180 quoting), or null when a quoted cell is never closed. */
function csvRecords(text: string, delimiter: string): string[][] | null {
  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (c === delimiter || c === "\n" || c === "\r") {
      record.push(cell);
      cell = "";
      if (c === delimiter) continue;
      if (c === "\r" && text[i + 1] === "\n") i++;
      records.push(record);
      record = [];
    } else cell += c;
  }
  if (quoted) return null;
  if (cell !== "" || record.length > 0) records.push([...record, cell]);
  return records;
}

const COLUMN_NAMES = {
  code: ["code", "manufacturer code", "kod", "kod producenta"],
  quantity: ["quantity", "qty", "ilość", "ilosc"],
  brand: ["brand", "marka", "producent"],
};

/** Where the columns are, when the record is a header: it must name both the code and the quantity column. */
function headerOf(record: string[]) {
  const names = record.map((cell) => cell.trim().toLowerCase());
  const at = (known: string[]) => names.findIndex((name) => known.includes(name));
  const columns = { code: at(COLUMN_NAMES.code), quantity: at(COLUMN_NAMES.quantity), brand: at(COLUMN_NAMES.brand) };
  return columns.code >= 0 && columns.quantity >= 0 ? columns : null;
}

/** Columns code, quantity and optionally brand, in that order unless a header row names them. */
function readCsv(text: string): Rows {
  // A NUL means this is not a text file (an .xlsx, or UTF-16).
  const records = text.includes("\u0000") ? null : csvRecords(text.replace(/^\uFEFF/, ""), delimiterOf(text));
  if (!records) return { error: "unreadable" };
  const filled = records.filter((record) => record.some((cell) => cell.trim() !== ""));
  const header = filled.length > 0 ? headerOf(filled[0]) : null;
  const columns = header ?? { code: 0, quantity: 1, brand: 2 };
  const data = (header ? filled.slice(1) : filled).filter((record) => (record[columns.code] ?? "").trim() !== "");
  if (!header && data.length > 0 && data.every((record) => record.length < 2)) return { error: "unreadable" };
  const brandColumn = header ? header.brand >= 0 : data.some((record) => (record[columns.brand] ?? "").trim() !== "");
  const rows: StockImportRow[] = data.map((record) => {
    const code = record[columns.code].trim();
    const quantity = readQuantity(record[columns.quantity] ?? "");
    return brandColumn ? [code, quantity, (record[columns.brand] ?? "").trim()] : [code, quantity];
  });
  return { rows, brandColumn };
}

export function parseStockList(text: string, options: StockListOptions): StockList {
  const read = options.format === "paste" ? readPaste(text, options.quantity) : readCsv(text);
  if ("error" in read) return read;
  const { rows, brandColumn } = read;
  if (rows.length === 0) return { error: "empty" };
  if (rows.length > STOCK_IMPORT_MAX_ROWS) return { error: "too_many_rows" };
  const brand = brandColumn ? "" : options.brand?.trim();
  const input: StockImportInput = { mode: options.mode, ...(brand ? { brand } : {}), rows };
  if (new TextEncoder().encode(stockImportBody("preview", input)).byteLength > STOCK_IMPORT_MAX_BYTES) return { error: "too_large" };
  // The server would refuse these too, but only as a whole: here the user is told which value to shorten.
  if (rows.some(([code]) => code.length > STOCK_IMPORT_MAX_CODE)) return { error: "code_too_long" };
  if ([brand, ...rows.map((row) => row[2])].some((b) => b && b.length > STOCK_IMPORT_MAX_BRAND)) return { error: "brand_too_long" };
  return { input, brandColumn };
}

/** What `POST /stock-import` is asked to do with the rows. */
export type StockImportIntent = "preview" | "apply";

/** The request body, as compact JSON. */
export function stockImportBody(intent: StockImportIntent, input: StockImportInput) {
  return JSON.stringify({ intent, ...input });
}
