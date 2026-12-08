import { CURRENCIES, type Currency } from "~/lib/domain";
import { round3 } from "~/lib/round";
import { MIN_PACKAGE_SIZE } from "~/lib/schemas";
import type { Item } from "../db/schema";

export type Money = { amount: number; currency: Currency };

export type RestockInput = Pick<Item, "quantity" | "minQuantity" | "packageSize" | "price" | "currency">;

export type Restock = {
  /** In the item's unit, 0 or more, at most 3 decimals. */
  toBuy: number;
  /** null = no package size (or one under `MIN_PACKAGE_SIZE`), or the number of packs is not a finite number. */
  packs: number | null;
  /**
   * null = the item is skipped and is not in `totals`: no price, no package size, a cost that is not
   * a safe whole number of cents or a currency outside CURRENCIES.
   * Otherwise the item is in exactly one total, the one for its currency.
   */
  restockCost: Money | null;
};

export type RestockReport<T extends RestockInput> = {
  /** Same items, same order, with the restock fields added. */
  items: (T & Restock)[];
  /** One per currency with at least one costed item, in CURRENCIES order. Each equals the sum of that currency's `restockCost` rows (cents added as whole numbers). Empty if every item is skipped. */
  totals: Money[];
  /** Items whose restockCost is null. */
  skippedCount: number;
};

/** Removes floating point noise (0.1 + 0.2 = 0.30000000000000004) before rounding. */
const denoise = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Whole packages for an amount to buy (at least 1 for any amount above 0) and what they cost, priced per package
 * in whole currency units. Shared by `restockOf` and `shortfallOf`, so both skip the same costs.
 * `cents` is null for a cost that is not a safe whole number of cents or a currency outside CURRENCIES.
 */
function packsAndCost(
  toBuy: number,
  { packageSize, price, currency }: Pick<RestockInput, "packageSize" | "price" | "currency">,
): { packs: number | null; restockCost: Money | null; cents: number | null } {
  // A size under the minimum (0, or a tiny one stored before it) is no package size, as in the inventory value.
  const rawPacks =
    packageSize == null || packageSize < MIN_PACKAGE_SIZE ? null : toBuy === 0 ? 0 : Math.max(1, Math.ceil(denoise(toBuy / packageSize)));
  const packs = rawPacks != null && Number.isFinite(rawPacks) ? rawPacks : null;
  const cur = currency ?? "PLN";
  const rawCents = packs == null || price == null || price < 0 ? null : Math.round(denoise(packs * price * 100));
  const cents = rawCents != null && Number.isSafeInteger(rawCents) && CURRENCIES.includes(cur) ? rawCents : null;
  const restockCost: Money | null = cents == null ? null : { amount: cents / 100, currency: cur };
  return { packs, restockCost, cents };
}

/**
 * The one place that decides how much to buy and what it costs: buy up to twice the alert level,
 * in whole packages, priced per package in whole currency units. Pure: no database, no formatting.
 * `toBuy` may be Infinity for absurd stored values; such an item is skipped, never costed.
 */
function restockOf(input: RestockInput): { restock: Restock; cents: number | null } {
  const { quantity, minQuantity } = input;
  const toBuy = Math.max(0, round3((minQuantity ?? 0) * 2 - quantity));
  const { packs, restockCost, cents } = packsAndCost(toBuy, input);
  return { restock: { toBuy, packs, restockCost }, cents };
}

export type ShortfallInput = {
  /** What a design needs of this bead, in the unit of `quantity`. */
  need: number;
  /** What is in stock, in the same unit. */
  quantity: number;
  packageSize: number | null;
  price: number | null;
  currency: Currency | null;
};

export type ShortfallResult = {
  /** How much more is needed than is in stock, exact, 0 or more, at most 3 decimals. Never rounded to packages. */
  shortfall: number;
  /** A hint: whole packages that cover the Shortfall. null = no package size, or not a finite number. */
  packs: number | null;
  /** A hint: `packs` times the package price. null = no price, no packs, or a cost that cannot be held (see `Restock`). */
  cost: Money | null;
};

/**
 * The Shortfall of a design's need against stock (spec #26): the need minus the stock, exact, in the unit of the need.
 * Not `restockOf`, which is keyed on the alert level and buys up to twice of it. Pure: no database, no formatting.
 */
export function shortfallOf({ need, quantity, ...pack }: ShortfallInput): ShortfallResult {
  const shortfall = Math.max(0, round3(need - quantity));
  const { packs, restockCost } = packsAndCost(shortfall, pack);
  return { shortfall, packs, cost: restockCost };
}

export function restockReport<T extends RestockInput>(items: readonly T[]): RestockReport<T> {
  const centsByCurrency = new Map<Currency, number>();
  let skippedCount = 0;

  const rows = items.map((it) => {
    const { restock, cents } = restockOf(it);
    if (cents == null || restock.restockCost == null) {
      skippedCount++;
    } else {
      const cur = restock.restockCost.currency;
      centsByCurrency.set(cur, (centsByCurrency.get(cur) ?? 0) + cents);
    }
    return { ...it, ...restock };
  });

  const totals: Money[] = CURRENCIES.filter((c) => centsByCurrency.has(c)).map((currency) => ({
    amount: centsByCurrency.get(currency)! / 100,
    currency,
  }));

  return { items: rows, totals, skippedCount };
}
