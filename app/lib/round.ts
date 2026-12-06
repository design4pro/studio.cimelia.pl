/** Rounds to 3 decimals, the precision of every stock quantity, amount and weight in the app. */
export const round3 = (n: number) => Math.round(n * 1000) / 1000;
