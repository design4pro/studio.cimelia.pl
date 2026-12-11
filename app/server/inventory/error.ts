// On its own, so `../images` can throw it: `./items`, which re-exports it, imports `../images`.
export class InventoryError extends Error {
  constructor(
    public code:
      | "not_found"
      | "duplicate"
      | "invalid"
      | "insufficient_stock"
      | "already_linked"
      | "in_use"
      | "conflict"
      | "limit"
      | "unreadable_stock"
      | "too_large",
    message: string,
    /**
     * The input field the error is about ("categoryId", "locationId", "imageKey"), when there is one. For a `limit` of a
     * per-user cap, the cap (`UserCap`).
     */
    public field?: string,
    /** Every failing field of an input that did not parse, with its messages (`parseInput`). Absent for other errors. */
    public fields?: Record<string, string[]>,
  ) {
    super(message);
  }
}
