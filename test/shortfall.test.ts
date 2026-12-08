import { describe, expect, it } from "vitest";
import type { Currency } from "~/lib/domain";
import { shortfallOf } from "~/server/inventory/restock";

// Phase 4 spec #26, ticket #31: the pure need function. The Shortfall is exact, in the unit of the need;
// packs and cost are hints and never round the Shortfall itself.

type Row = {
  need: number;
  q: number;
  size: number | null;
  price: number | null;
  cur?: Currency | null;
};

const run = ({ need, q, size, price, cur = "PLN" }: Row) => shortfallOf({ need, quantity: q, packageSize: size, price, currency: cur });
const pln = (amount: number) => ({ amount, currency: "PLN" });

describe("shortfallOf", () => {
  // [name, row, shortfall, packs, cost]
  const cases: [string, Row, number, number | null, { amount: number; currency: string } | null][] = [
    ["N1 basic", { need: 10, q: 4, size: 5, price: 2 }, 6, 2, pln(4)],
    ["N2 the Shortfall is exact, not whole packs", { need: 12, q: 3, size: 10, price: 4.3 }, 9, 1, pln(4.3)],
    ["N3 several packs", { need: 30, q: 3, size: 10, price: 4.3 }, 27, 3, pln(12.9)],
    ["N4 stock covers the need", { need: 5, q: 8, size: 10, price: 4.3 }, 0, 0, pln(0)],
    // Near miss for N4: stock equal to the need is still covered; one gram short is a Shortfall of one gram.
    ["N5 stock equals the need", { need: 5, q: 5, size: 10, price: 4.3 }, 0, 0, pln(0)],
    ["N6 one thousandth short", { need: 5, q: 4.999, size: 10, price: 4.3 }, 0.001, 1, pln(4.3)],
    ["N7 no stock at all", { need: 4.2, q: 0, size: 10, price: 4.3 }, 4.2, 1, pln(4.3)],
    ["N8 noise in the subtraction: 0.3 - 0.1", { need: 0.3, q: 0.1, size: null, price: null }, 0.2, null, null],
    ["N9 noise in the pack division: 0.3 / 0.1", { need: 0.3, q: 0, size: 0.1, price: 2 }, 0.3, 3, pln(6)],
    ["N10 no package size", { need: 10, q: 4, size: null, price: 4.3 }, 6, null, null],
    ["N11 package size 0", { need: 10, q: 4, size: 0, price: 4.3 }, 6, null, null],
    ["N12 package size below 0", { need: 10, q: 4, size: -10, price: 4.3 }, 6, null, null],
    ["N13 no price", { need: 10, q: 4, size: 10, price: null }, 6, 1, null],
    ["N14 price 0 is a price", { need: 10, q: 4, size: 10, price: 0 }, 6, 1, pln(0)],
    ["N15 price below 0", { need: 10, q: 4, size: 10, price: -1 }, 6, 1, null],
    ["N16 no currency counts as PLN", { need: 10, q: 4, size: 10, price: 4.3, cur: null }, 6, 1, pln(4.3)],
    ["N17 covered, no package size", { need: 5, q: 8, size: null, price: 4.3 }, 0, null, null],
    ["N18 covered, no price", { need: 5, q: 8, size: 10, price: null }, 0, 0, null],
    ["N19 a need of 0", { need: 0, q: 0, size: 10, price: 4.3 }, 0, 0, pln(0)],
    // A size stored before the minimum package size: under 0.001 it is no package size.
    ["N20 package size just under the minimum", { need: 10, q: 4, size: 0.0009, price: 4.3 }, 6, null, null],
    ["N21 package size 5e-324, covered", { need: 5, q: 8, size: 5e-324, price: 4.3 }, 0, null, null],
    ["N22 the minimum is a size", { need: 10, q: 4, size: 0.001, price: 0.01 }, 6, 6000, pln(60)],
  ];

  it.each(cases)("%s", (_name, row, shortfall, packs, cost) => {
    expect(run(row)).toEqual({ shortfall, packs, cost });
  });

  it("skips a cost it cannot hold as whole cents, like the restock cost", () => {
    const r = run({ need: 10, q: 0, size: 1, price: Number.MAX_VALUE });
    expect(r.packs).toBe(10);
    expect(r.cost).toBeNull();
  });
});
