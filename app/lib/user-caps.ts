/**
 * The most one user can have of each (issue #229): well above real use, well below what fills the 10 GB D1 database or
 * the R2 bucket. Designs have their own cap (`MAX_DESIGNS_PER_USER`, ADR 0009).
 */
export const USER_CAPS = {
  items: 5_000,
  beads: 5_000,
  stockMovements: 100_000,
  images: 1_000,
  stamps: 100,
} as const;

export type UserCap = keyof typeof USER_CAPS;

/** True for the `field` of a `limit` error that names the cap it ran into. Other `limit` errors have none. */
export const isUserCap = (field: unknown): field is UserCap => typeof field === "string" && Object.hasOwn(USER_CAPS, field);

/** The cap that refused a write, read from what an action answers (`toHttp`); null for any other answer. */
export function capOf(answer: unknown): UserCap | null {
  const refusal = answer as { error?: unknown; field?: unknown } | null | undefined;
  return refusal?.error === "limit" && isUserCap(refusal.field) ? refusal.field : null;
}
