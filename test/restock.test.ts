import { describe, expect, it } from "vitest";
import type { Currency } from "~/lib/domain";
import { restockReport, type RestockInput } from "~/server/inventory/restock";

type Row = {
  m: number | null;
  q: number;
  size: number | null;
  price: number | null;
  cur?: Currency | null;
};

// Builds a full input; currency defaults to PLN, `cur: null` means "not stored".
function input({ m, q, size, price, cur = "PLN" }: Row): RestockInput {
  return { quantity: q, minQuantity: m, packageSize: size, price, currency: cur };
}

function one(row: Row) {
  const { items } = restockReport([input(row)]);
  return items[0];
}

const pln = (amount: number) => ({ amount, currency: "PLN" });

describe("restockReport: one item", () => {
  // [name, row, toBuy, packs, restockCost]
  const cases: [string, Row, number, number | null, { amount: number; currency: string } | null][] = [
    ["R1 basic", { m: 5, q: 4, size: 10, price: 4.3 }, 6, 1, pln(4.3)],
    ["R2 several packs", { m: 12, q: 3, size: 10, price: 4.3 }, 21, 3, pln(12.9)],
    ["R3 exact fit", { m: 5, q: 0, size: 10, price: 4.3 }, 10, 1, pln(4.3)],
    ["R4 noise: 0.3 / 0.3 is one pack", { m: 0.2, q: 0.1, size: 0.3, price: 2 }, 0.3, 1, pln(2)],
    ["R5 noise: 0.3 / 0.1 is three packs", { m: 0.2, q: 0.1, size: 0.1, price: 2 }, 0.3, 3, pln(6)],
    ["R6 tiny need is still one pack", { m: 0.001, q: 0, size: 10000, price: 5 }, 0.002, 1, pln(5)],
    ["R7 no price", { m: 5, q: 4, size: 10, price: null }, 6, 1, null],
    ["R8 no size", { m: 5, q: 4, size: null, price: 4.3 }, 6, null, null],
    ["R9 size 0", { m: 5, q: 4, size: 0, price: 4.3 }, 6, null, null],
    ["R10 size below 0", { m: 5, q: 4, size: -10, price: 4.3 }, 6, null, null],
    ["R11 price 0 is a price", { m: 5, q: 4, size: 10, price: 0 }, 6, 1, pln(0)],
    ["R12 price below 0", { m: 5, q: 4, size: 10, price: -1 }, 6, 1, null],
    ["R13 nothing to buy", { m: 0, q: 0, size: 10, price: 4.3 }, 0, 0, pln(0)],
    ["R14 nothing to buy, no price", { m: 0, q: 0, size: 10, price: null }, 0, 0, null],
    ["R15 no currency counts as PLN", { m: 5, q: 4, size: 10, price: 4.3, cur: null }, 6, 1, pln(4.3)],
    ["R16 cents round half up despite float", { m: 5, q: 4, size: 10, price: 1.005 }, 6, 1, pln(1.01)],
    ["R17 cents, 3 packs", { m: 12, q: 3, size: 10, price: 1.335 }, 21, 3, pln(4.01)],
    ["R18 min is null", { m: null, q: 0, size: 10, price: 4.3 }, 0, 0, pln(0)],
    // 0.035 / 0.005 is 7.000000000000001 in floats: without denoise on packs this needs 8.
    ["R20 noise in the pack division only", { m: 0.0175, q: 0, size: 0.005, price: 2 }, 0.035, 7, pln(14)],
    ["R21 size 0, nothing to buy", { m: 0, q: 0, size: 0, price: 4.3 }, 0, null, null],
    ["R19 stock above target", { m: 5, q: 11, size: 10, price: 4.3 }, 0, 0, pln(0)],
    // A size stored before the minimum package size: under 0.001 it is no package size, as in the inventory value.
    ["R22 size just under the minimum", { m: 5, q: 4, size: 0.0009, price: 4.3 }, 6, null, null],
    ["R23 size 5e-324, nothing to buy", { m: 0, q: 0, size: 5e-324, price: 4.3 }, 0, null, null],
    ["R24 the minimum is a size", { m: 5, q: 4, size: 0.001, price: 0.01 }, 6, 6000, pln(60)],
  ];

  it.each(cases)("%s", (_name, row, toBuy, packs, restockCost) => {
    const r = one(row);
    expect(r.toBuy).toBe(toBuy);
    expect(r.packs).toBe(packs);
    expect(r.restockCost).toEqual(restockCost);
  });
});

describe("restockReport: whole report", () => {
  it("T1 empty input", () => {
    expect(restockReport([])).toEqual({ items: [], totals: [], skippedCount: 0 });
  });

  it("T2 mixed currencies, skipped items, order kept", () => {
    const r2 = input({ m: 12, q: 3, size: 10, price: 4.3 }); // 12.9 PLN
    const r1eur = input({ m: 5, q: 4, size: 10, price: 4.3, cur: "EUR" }); // 4.3 EUR
    const r15 = input({ m: 5, q: 4, size: 10, price: 4.3, cur: null }); // 4.3 PLN
    const r7 = input({ m: 5, q: 4, size: 10, price: null });
    const r8 = input({ m: 5, q: 4, size: null, price: 4.3 });
    const report = restockReport([r2, r1eur, r15, r7, r8]);
    expect(report.totals).toEqual([
      { amount: 17.2, currency: "PLN" },
      { amount: 4.3, currency: "EUR" },
    ]);
    expect(report.skippedCount).toBe(2);
    expect(report.items.map((i) => i.restockCost?.amount ?? null)).toEqual([12.9, 4.3, 4.3, null, null]);
    expect(report.items.map((i) => i.currency)).toEqual(["PLN", "EUR", null, "PLN", "PLN"]);
  });

  it("T3 totals follow PLN, EUR, USD order whatever the input order", () => {
    const base = { m: 5, q: 4, size: 10, price: 1 };
    const report = restockReport([input({ ...base, cur: "USD" }), input({ ...base, cur: "EUR" }), input({ ...base, cur: "PLN" })]);
    expect(report.totals.map((t) => t.currency)).toEqual(["PLN", "EUR", "USD"]);
  });

  it("T4 totals add cents, not floats (0.1 + 0.2 is exactly 0.3)", () => {
    const report = restockReport([input({ m: 5, q: 4, size: 10, price: 0.1 }), input({ m: 5, q: 4, size: 10, price: 0.2 })]);
    expect(report.totals).toHaveLength(1);
    expect(report.totals[0].amount).toBe(0.3);
  });

  it("T5 an item with neither price nor size is skipped once", () => {
    const report = restockReport([input({ m: 5, q: 4, size: null, price: null })]);
    expect(report.skippedCount).toBe(1);
    expect(report.totals).toEqual([]);
  });

  it("T6 a currency with only free items still has a total of 0", () => {
    const report = restockReport([input({ m: 5, q: 4, size: 10, price: 0 })]);
    expect(report.totals).toEqual([{ amount: 0, currency: "PLN" }]);
    expect(report.skippedCount).toBe(0);
  });

  it("T7 extra fields on the input are kept", () => {
    const row = { ...input({ m: 5, q: 4, size: 10, price: 4.3 }), name: "Cobalt", id: "x1" };
    const [out] = restockReport([row]).items;
    expect(out).toMatchObject({ name: "Cobalt", id: "x1", toBuy: 6, packs: 1 });
  });
});

describe("restockReport: costs that cannot be calculated exactly are skipped", () => {
  const r1 = input({ m: 5, q: 4, size: 10, price: 4.3 }); // 4.3 PLN

  it("X1 an overflowing quantity (min 1e308 doubles to Infinity) is skipped and does not poison the total", () => {
    // 1e308 * 2 = Infinity -> toBuy Infinity -> packs Infinity; Infinity * price 0 = NaN cents.
    const extreme = input({ m: 1e308, q: 0, size: 1, price: 0 });
    const report = restockReport([extreme, r1]);
    expect(report.items[0].packs).toBeNull();
    expect(report.items[0].restockCost).toBeNull();
    expect(report.totals).toEqual([{ amount: 4.3, currency: "PLN" }]);
    expect(report.skippedCount).toBe(1);
  });

  it("X2 a finite cost beyond the safe integer range is skipped", () => {
    // min 1e10, stock 0 -> toBuy 2e10; size 1 -> 2e10 packs; price 1e7 -> 2e17 PLN = 2e19 cents > 2^53 - 1.
    const huge = input({ m: 1e10, q: 0, size: 1, price: 1e7 });
    const report = restockReport([huge, r1]);
    expect(report.items[0].packs).toBe(2e10);
    expect(report.items[0].restockCost).toBeNull();
    expect(report.totals).toEqual([{ amount: 4.3, currency: "PLN" }]);
    expect(report.skippedCount).toBe(1);
  });

  it("X3 a currency outside CURRENCIES is skipped, so every costed row is in a total", () => {
    const gbp = input({ m: 5, q: 4, size: 10, price: 4.3, cur: "GBP" as unknown as Currency });
    const report = restockReport([gbp, r1]);
    expect(report.items[0].restockCost).toBeNull();
    expect(report.totals).toEqual([{ amount: 4.3, currency: "PLN" }]);
    expect(report.skippedCount).toBe(1);
  });
});
