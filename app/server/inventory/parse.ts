import { z } from "zod";
import { InventoryError } from "./items";

/**
 * Parses `input` with a core schema. A failure is `InventoryError("invalid")` whose `fields` holds every
 * failing field (an issue with no field goes under "form") and whose `field` is the first of them.
 */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const { formErrors, fieldErrors } = z.flattenError(parsed.error);
  const fields: Record<string, string[]> = { ...(fieldErrors as Record<string, string[]>) };
  if (formErrors.length) fields.form = formErrors;
  const first = parsed.error.issues[0]?.path[0];
  throw new InventoryError("invalid", "Invalid input", typeof first === "string" ? first : undefined, fields);
}
