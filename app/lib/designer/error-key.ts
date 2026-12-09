// The one map from the `error` of a design action's answer to the key of its toast message, for the design page and the
// design list. Pure.

const KEYS = {
  not_found: "designs.errors.not_found",
  limit: "designs.errors.limit",
  too_large: "designs.errors.too_large",
} as const;

/** The translation key for `error`; any other error, and no error at all, is the generic one. */
export function designErrorKey(error: unknown): (typeof KEYS)[keyof typeof KEYS] | "designs.errors.generic" {
  return typeof error === "string" && Object.hasOwn(KEYS, error) ? KEYS[error as keyof typeof KEYS] : "designs.errors.generic";
}
