/**
 * A stored stock that is no number: an infinity the old inputs could write, which D1 reads back as null. Nothing can be
 * added to it or removed from it; only setting the quantity repairs it. `countedStock` is the same rule in SQL.
 */
export const isUnreadableStock = (quantity: number | null) => !Number.isFinite(quantity);
