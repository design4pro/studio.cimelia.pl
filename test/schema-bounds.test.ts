// Every string, array and record that a schema of ~/lib/schemas takes is bounded. An unbounded `brand` of the Stock
// import was copied into each of 5 000 rows, and a build and two reviews passed it
// (docs/retro/2026-12-08-phase-6b-stock-bulk.md, item 1).
// The walk does not check: schemas outside app/lib/schemas.ts (the MCP tool schemas among them), the raw value before a
// preprocess, how large a limit is, or number limits.
import { describe, expect, it } from "vitest";
import { z } from "zod";
import * as schemas from "~/lib/schemas";

/** `schema.path` to a one-line reason why it needs no limit. */
const ALLOWED: Record<string, string> = {};

/**
 * The paths of the strings, arrays and records in `schema` that have no limit, and of the nodes the walk cannot see into
 * (`{}`: unknown, custom, a cycle). It renders what a caller sends (`io: "input"`): the output of a `.transform()` renders as
 * `{}`, which would hide the string behind it.
 */
function unbounded(schema: z.ZodType, name: string): string[] {
  const found = new Set<string>();
  const walk = (node: z.core.JSONSchema.BaseSchema, path: string) => {
    // A nullable string renders as `type: ["string", "null"]`.
    const types = [node.type].flat();
    const branches = [...(node.anyOf ?? []), ...(node.oneOf ?? []), ...(node.allOf ?? [])];
    const listed = node.enum !== undefined || node.const !== undefined;
    if (node.type === undefined && !listed && branches.length === 0) found.add(path);
    // A `format` (uri, email) or a `pattern` is no limit.
    if (types.includes("string") && !listed && node.maxLength === undefined) found.add(path);
    // A fixed tuple renders with `maxItems`; one that takes a rest renders without it.
    if (types.includes("array") && node.maxItems === undefined) found.add(path);
    // A record or a loose object takes any number of keys. A strict object renders `additionalProperties: false`, and a
    // record of an enum lists its keys.
    const keys = node.propertyNames as z.core.JSONSchema.BaseSchema | undefined;
    const open = Boolean(node.additionalProperties) || keys !== undefined;
    if (open && keys?.enum === undefined && node.maxProperties === undefined) found.add(path);

    // A child that is `false` allows nothing, so there is nothing to walk.
    const visit = (child: unknown, at: string) => {
      if (typeof child === "object" && child !== null) walk(child as z.core.JSONSchema.BaseSchema, at);
    };
    for (const branch of branches) visit(branch, path);
    for (const [key, child] of Object.entries(node.properties ?? {})) visit(child, `${path}.${key}`);
    visit(node.additionalProperties, `${path}.*`);
    visit(node.propertyNames, `${path}.{key}`);
    for (const [i, child] of (node.prefixItems ?? []).entries()) visit(child, `${path}[${i}]`);
    visit(node.items, `${path}[]`);
  };
  walk(z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }), name);
  return [...found];
}

const exported = Object.entries(schemas).filter((entry): entry is [string, z.ZodType] => entry[1] instanceof z.ZodType);

describe("the walk sees an unbounded string, array or record", () => {
  const text = z.string();
  it.each<[string, z.ZodType, string]>([
    ["behind a preprocess", z.preprocess((v) => v, text.nullable().optional()), "s"],
    ["that may be null", text.nullable(), "s"],
    ["as an array that may be null", z.array(z.number()).nullable(), "s"],
    ["with an overwrite", text.overwrite((v) => v.toLowerCase()), "s"],
    ["with a refine", text.refine((v) => v.length < 2), "s"],
    ["with a regex, which is no limit", text.regex(/^a*$/), "s"],
    ["with a format, which is no limit", z.url(), "s"],
    ["before a transform", text.transform((v) => v.length), "s"],
    ["before a catch and a default", z.object({ a: text.catch("").default("") }), "s.a"],
    ["in a discriminated union", z.discriminatedUnion("t", [z.object({ t: z.literal("a"), a: text })]), "s.a"],
    ["in a tuple in an array", z.array(z.tuple([text])).max(1), "s[][0]"],
    ["as an array", z.array(text.max(1)), "s"],
    ["as the rest of a tuple", z.tuple([text.max(1)]).rest(z.number()), "s"],
    ["as a record key", z.record(text, z.number()), "s.{key}"],
    ["as a record of any number of keys", z.record(text.max(1), z.number()), "s"],
    ["as an unknown value", z.object({ a: z.unknown() }), "s.a"],
    ["as an extra key of a loose object", z.looseObject({}), "s.*"],
  ])("%s", (_, schema, path) => {
    expect(unbounded(schema, "s")).toContain(path);
  });

  it("and passes the bounded ones", () => {
    const bounded = z.object({
      max: z.preprocess((v) => v, text.max(1).nullable().optional()),
      transformed: text.max(1).transform((v) => v.length),
      choice: z.enum(["a"]),
      literal: z.literal("a"),
      url: z.url().max(1),
      list: z.array(text.max(1)).max(1),
      tuple: z.tuple([text.max(1), z.number(), z.boolean()]),
      nothing: z.null(),
      closed: z.strictObject({ a: text.max(1) }),
      keyed: z.record(z.enum(["a"]), z.number()),
    });
    expect(unbounded(bounded, "s")).toEqual([]);
  });
});

describe("every string, array and record of ~/lib/schemas is bounded", () => {
  it("walks the exported schemas", () => {
    expect(exported.map(([name]) => name)).toEqual(expect.arrayContaining(["stockImportSchema", "bulkSchema", "designFileSchema"]));
  });

  it.each(exported)("%s", (name, schema) => {
    expect(unbounded(schema, name).filter((path) => !(path in ALLOWED))).toEqual([]);
  });

  it("has no exception that nothing needs", () => {
    const found = new Set(exported.flatMap(([name, schema]) => unbounded(schema, name)));
    expect(Object.keys(ALLOWED).filter((path) => !found.has(path))).toEqual([]);
  });
});

// The hex and symbol limits repeat what the regex and the symbol list already refuse. The first issue is the one a
// caller reads, so a value that is too long must still get the message of the older rule.
describe("a value that is too long keeps its message", () => {
  const saveInput = (entry: { hex?: string; symbol?: string }) => ({
    revision: "r",
    cols: 1,
    rows: 1,
    grid: ".",
    mask: null,
    palette: [{ kind: "custom", label: "Red", hex: "#1a2b3c", symbol: "A", ...entry }],
  });
  const notHex = "Invalid string: must match pattern /^#[0-9a-fA-F]{6}$/";

  it.each<[string, z.ZodType, unknown, string]>([
    ["the colour of a Bead", schemas.beadCreateSchema, { name: "Red", colorHex: "#1a2b3c0" }, notHex],
    ["the colour of a palette entry", schemas.designSaveSchema, saveInput({ hex: "#1a2b3c0" }), notHex],
    ["the symbol of a palette entry", schemas.designSaveSchema, saveInput({ symbol: "AB" }), "Unknown symbol"],
  ])("%s", (_, schema, value, message) => {
    expect(schema.safeParse(value).error?.issues[0]?.message).toBe(message);
  });
});
