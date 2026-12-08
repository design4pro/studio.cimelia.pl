/**
 * The browser's Stock import parser (spec #76, ticket #85; seam 2): pasted codes or CSV text in, the body of
 * `POST /stock-import` out. Pure: no database, no DOM. What a row matches is the server's (test/stock-import.test.ts).
 */
import { describe, expect, it } from "vitest";
import { stockImportSchema } from "~/lib/schemas";
import { parseStockList, stockImportBody, type StockListOptions } from "~/lib/stock-import";

const paste = (text: string, over: Partial<StockListOptions> = {}) => parseStockList(text, { format: "paste", mode: "add", ...over });

function parsed(result: ReturnType<typeof parseStockList>) {
  if ("error" in result) throw new Error(`expected rows, got ${result.error}`);
  return result;
}

describe("paste", () => {
  it("decision 3: one code per line, trimmed, blank lines skipped, each with the one quantity", () => {
    const { input } = parsed(paste("  25c \r\n\r\nTR-11-1\n   \nDB-0010", { quantity: "5" }));
    expect(input).toEqual({
      mode: "add",
      rows: [
        ["25c", 5],
        ["TR-11-1", 5],
        ["DB-0010", 5],
      ],
    });
  });

  it("decision 3: with no quantity, each row asks for one package", () => {
    expect(parsed(paste("A\nB", { quantity: "  " })).input.rows).toEqual([
      ["A", "pack"],
      ["B", "pack"],
    ]);
    expect(parsed(paste("A")).input.rows).toEqual([["A", "pack"]]);
  });

  it("the brand is sent once for the import, trimmed, and left out when blank", () => {
    expect(parsed(paste("A", { brand: "  Toho " })).input.brand).toBe("Toho");
    expect("brand" in parsed(paste("A", { brand: "   " })).input).toBe(false);
  });
});

describe("quantities", () => {
  const quantityOf = (quantity: string) => parsed(paste("A", { quantity })).input.rows[0][1];

  it.each([
    ["2,5", 2.5],
    ["2.5", 2.5],
    [" 10 ", 10],
    [",5", 0.5],
    ["0", 0],
    // Negative and zero are numbers: the server says which of them it refuses.
    ["-3", -3],
  ])("decision 5: %j is %d", (text, value) => {
    expect(quantityOf(text)).toBe(value);
  });

  it.each(["abc", "5g", "2,5,0", "1 000", "1e3", "0x10", "Infinity", "2.", "--1", "9".repeat(400)])(
    "decision 6: near miss, %j cannot be read and is sent as null",
    (text) => {
      expect(quantityOf(text)).toBeNull();
    },
  );
});

const csv = (text: string, over: Partial<StockListOptions> = {}) => parseStockList(text, { format: "csv", mode: "set", ...over });

describe("CSV", () => {
  it("decision 3: code and quantity columns, trimmed; two-column rows are [code, quantity]", () => {
    expect(parsed(csv(" 25c , 5\r\nTR-11-1,0\r\n"))).toEqual({
      brandColumn: false,
      input: {
        mode: "set",
        rows: [
          ["25c", 5],
          ["TR-11-1", 0],
        ],
      },
    });
  });

  it("decision 10: a brand column makes [code, quantity, brand] rows, and the import's own brand is not sent", () => {
    const result = parsed(csv("25C;2,5; Toho \nDB-0010;3;\n", { brand: "Preciosa" }));
    expect(result.brandColumn).toBe(true);
    expect(result.input).toEqual({
      mode: "set",
      rows: [
        ["25C", 2.5, "Toho"],
        ["DB-0010", 3, ""],
      ],
    });
  });

  it("with no brand column the import's brand is sent once", () => {
    expect(parsed(csv("A,1", { brand: "Toho" })).input).toEqual({ mode: "set", brand: "Toho", rows: [["A", 1]] });
  });

  it("an empty third column (a trailing delimiter) is not a brand column", () => {
    expect(parsed(csv("A;1;\nB;2;")).input.rows).toEqual([
      ["A", 1],
      ["B", 2],
    ]);
  });

  it("a semicolon or tab file keeps its decimal commas; a comma file needs them quoted", () => {
    expect(parsed(csv("A;2,5")).input.rows).toEqual([["A", 2.5]]);
    expect(parsed(csv("A\t2,5")).input.rows).toEqual([["A", 2.5]]);
    expect(parsed(csv('A,"2,5"')).input.rows).toEqual([["A", 2.5]]);
  });

  it('quoted cells keep delimiters, line breaks and doubled quotes; a quote inside a cell is text (size 15/0")', () => {
    expect(parsed(csv('\uFEFF"A;1";2\n"B ""x""";3\nC 15";4\n"D\nE";5')).input.rows).toEqual([
      ["A;1", 2],
      ['B "x"', 3],
      ['C 15"', 4],
      ["D\nE", 5],
    ]);
  });

  it.each([
    ["code,quantity,brand\nA,1,Toho"],
    ["Kod;Ilość;Marka\nA;1;Toho"],
    ["Kod producenta;ILOŚĆ;Producent\nA;1;Toho"],
    // A header names its columns, so they may be in any order, with others between them.
    ["Brand,Name,Qty,Code\nToho,Cobalt,1,A"],
  ])("a header row names the columns and is not a row: %j", (text) => {
    expect(parsed(csv(text)).input.rows).toEqual([["A", 1, "Toho"]]);
  });

  it("near miss: a first row that does not name both a code and a quantity column is a row like any other", () => {
    expect(parsed(csv("code,5\nA,1")).input.rows).toEqual([
      ["code", 5],
      ["A", 1],
    ]);
    expect(parsed(csv("Symbol;Ile\nA;1")).input.rows).toEqual([
      ["Symbol", null],
      ["A", 1],
    ]);
  });

  it("a row with a missing or unreadable quantity is sent with null", () => {
    expect(parsed(csv("A;1\nB\nC;\nD;two")).input.rows).toEqual([
      ["A", 1],
      ["B", null],
      ["C", null],
      ["D", null],
    ]);
  });

  it("rows with no code are skipped (the blank rows of a spreadsheet)", () => {
    expect(parsed(csv("A;1\n;\n\n;;\n")).input.rows).toEqual([["A", 1]]);
  });

  it.each([
    ["a single column: there is no quantity", "A\nB\nC"],
    ["a quote that is never closed", 'A;1\n"B;2'],
    ["a binary file (a spreadsheet saved as .xlsx)", "PK\u0003\u0004\u0000\u0000;1"],
  ])("a file that cannot be read is refused: %s", (_name, text) => {
    expect(csv(text)).toEqual({ error: "unreadable" });
  });

  it("an empty file, or a header with no rows, is an empty list", () => {
    expect(csv("")).toEqual({ error: "empty" });
    expect(csv("code,quantity\n")).toEqual({ error: "empty" });
  });

  it("decision 6: 5 000 rows after a header pass, 5 001 are refused", () => {
    const text = (n: number) => `code,quantity\n${Array.from({ length: n }, (_, i) => `C${i},1`).join("\n")}`;
    expect(parsed(csv(text(5000))).input.rows).toHaveLength(5000);
    expect(csv(text(5001))).toEqual({ error: "too_many_rows" });
  });

  it("decision 10: the maximal payload (5 000 rows, 24-character codes, a brand column) fits 256 KiB", () => {
    const text = Array.from({ length: 5000 }, (_, i) => `${String(i).padStart(24, "C")};99999,999;Preciosa`).join("\n");
    const { input } = parsed(csv(text));
    expect(input.rows).toHaveLength(5000);
    const bytes = new TextEncoder().encode(stockImportBody("preview", input)).byteLength;
    expect(bytes).toBeLessThanOrEqual(262_144);
    expect(stockImportSchema.safeParse(input).success).toBe(true);
  });
});

describe("refused before anything is sent", () => {
  const codes = (n: number) => Array.from({ length: n }, (_, i) => `C${i}`).join("\n");

  it("decision 6: 5 000 rows pass, 5 001 are refused", () => {
    expect(parsed(paste(codes(5000))).input.rows).toHaveLength(5000);
    expect(paste(codes(5001))).toEqual({ error: "too_many_rows" });
  });

  it("blank lines do not count towards the 5 000 rows", () => {
    expect(parsed(paste(`\n\n${codes(5000)}\n\n`)).input.rows).toHaveLength(5000);
  });

  it("nothing but blank lines is an empty list", () => {
    expect(paste("")).toEqual({ error: "empty" });
    expect(paste(" \n\t\r\n")).toEqual({ error: "empty" });
  });

  it("decision U4: a list whose payload is over 256 KiB is refused, the route would not take it", () => {
    const long = Array.from({ length: 2000 }, (_, i) => `${i}-${"x".repeat(200)}`).join("\n");
    expect(paste(long)).toEqual({ error: "too_large" });
  });

  it("decision 6: a code over 64 characters is refused in the browser, 64 pass", () => {
    const code = "c".repeat(64);
    // Counted after trimming, as the server does.
    expect(parsed(paste(`  ${code}  `)).input.rows).toEqual([[code, "pack"]]);
    expect(paste(`A\n${code}c`)).toEqual({ error: "code_too_long" });
    expect(csv(`A;1\n${code}c;1`)).toEqual({ error: "code_too_long" });
  });

  it("decision 6: a brand over 200 characters is refused in the browser, in the field or in the column", () => {
    const brand = "b".repeat(200);
    expect(parsed(paste("A", { brand: `  ${brand}  ` })).input.brand).toBe(brand);
    expect(paste("A", { brand: `${brand}b` })).toEqual({ error: "brand_too_long" });
    expect(parsed(csv(`A;1;${brand}`)).input.rows).toEqual([["A", 1, brand]]);
    expect(csv(`A;1;Toho\nB;1;${brand}b`)).toEqual({ error: "brand_too_long" });
    // The field's brand is not sent when the file has a brand column, so it is not judged.
    expect(parsed(csv("A;1;Toho", { brand: `${brand}b` })).input.rows).toEqual([["A", 1, "Toho"]]);
  });
});
