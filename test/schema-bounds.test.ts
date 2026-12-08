// Every string, array and record that a schema of ~/lib/schemas or an MCP tool takes is bounded. An unbounded `brand` of
// the Stock import was copied into each of 5 000 rows, and a build and two reviews passed it
// (docs/retro/2026-12-08-phase-6b-stock-bulk.md, item 1). The MCP tool schemas are read from the `tools/list` of the built
// server, so a new tool is walked without an edit here.
// The walk does not check: other schemas outside app/lib/schemas.ts, the raw value before a preprocess or a trim, how
// large a limit is, or number limits.
import { env } from "cloudflare:workers";
import { createMcpHandler, ProtocolErrorCode } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import * as schemas from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { buildMcpServer } from "~/server/mcp/server";

/** `schema.path` to a one-line reason why it needs no limit. */
const ALLOWED: Record<string, string> = {};

/**
 * The paths of the strings, arrays and records in `schema` that have no limit, and of the nodes the walk cannot see into
 * (`{}`: unknown, custom, a cycle). It renders what a caller sends (`io: "input"`): the output of a `.transform()` renders as
 * `{}`, which would hide the string behind it.
 */
const unbounded = (schema: z.ZodType, name: string) => unboundedJson(z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }), name);

/** `unbounded` of a JSON Schema, which is what an MCP client is sent. */
function unboundedJson(root: z.core.JSONSchema.BaseSchema, name: string): string[] {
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
  walk(root, name);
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

type Tool = { name: string; inputSchema: z.core.JSONSchema.BaseSchema };

async function rpc(method: string, params: Record<string, unknown>) {
  const handler = createMcpHandler(() => buildMcpServer(createDb(env.DB), "schema-bounds", "http://localhost:5173"), {
    legacy: "stateless",
  });
  const res = await handler.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const text = await res.text();
  const dataLine = text.split("\n").find((l) => l.startsWith("data: "));
  return JSON.parse(dataLine ? dataLine.slice(6) : text);
}

const listTools = async (): Promise<Tool[]> => (await rpc("tools/list", {})).result.tools;

// The fields a tool declares itself, with the limit of each: that of the field of ~/lib/schemas that it feeds (`query`
// feeds the filters' `q`). A trimmed field feeds a schema that trims before it measures, so padding does not count; an
// exact one is matched as sent.
const TRIMMED = {
  "search_items.query": 100,
  "search_items.categoryId": 64,
  "search_items.locationId": 64,
  "search_items.sizeLabel": 32,
  "import_from_url.categoryId": 64,
  "import_from_url.locationId": 64,
  "search_catalog.query": 100,
  "search_catalog.brand": 200,
  "search_catalog.sizeLabel": 32,
  "list_designs.query": 100,
  "list_designs.collection": 80,
};
const EXACT = {
  "get_item.id": 64,
  "get_item.manufacturerCode": 64,
  "get_item.brand": 200,
  "update_item.id": 64,
  "adjust_stock.id": 64,
  "archive_item.id": 64,
  "get_design_materials.id": 64,
};
const URLS = {
  "import_from_url.url": 2000,
  "import_to_catalog.url": 2000,
};

describe("every string, array and record of the MCP tool inputs is bounded", () => {
  it("walks the input schema of every tool the server advertises", async () => {
    const tools = await listTools();
    // Fails when the server lists no tools, so the walk below cannot pass by seeing nothing.
    expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining(["search_items", "create_item", "search_catalog"]));
    expect(tools.flatMap((t) => unboundedJson(t.inputSchema, t.name))).toEqual([]);
  });

  // A resource template and a prompt take input from a caller too, and nothing walks them: the first of either fails
  // here until it is covered.
  it("has no resource template and no prompt", async () => {
    const offered = async (method: string, key: string) => {
      const { result, error } = await rpc(method, {});
      // The server has no capability of this kind. Any other error is the value, so that it fails the comparison.
      if (error?.code === ProtocolErrorCode.MethodNotFound) return [];
      return error ?? result[key];
    };
    expect(await offered("resources/templates/list", "resourceTemplates")).toEqual([]);
    expect(await offered("prompts/list", "prompts")).toEqual([]);
  });

  // The walk takes any limit, so the numbers are written out.
  it("gives the plain tool fields the limits of ~/lib/schemas", async () => {
    const expected = { ...TRIMMED, ...EXACT, ...URLS };
    const tools = await listTools();
    const limit = (path: string) => {
      const [tool, field] = path.split(".");
      const node = tools.find((t) => t.name === tool)?.inputSchema.properties?.[field];
      return (node as z.core.JSONSchema.BaseSchema | undefined)?.maxLength;
    };
    expect(Object.fromEntries(Object.keys(expected).map((path) => [path, limit(path)]))).toEqual(expected);
  });
});

// The page of `import_from_url` is a private address: the import guard refuses it, past the input check and before any
// fetch.
describe("an MCP text that is padded keeps the answer of ~/lib/schemas", () => {
  const padded = (length: number) => `  ${"x".repeat(length)}  `;
  const refusal = async (name: string, args: Record<string, unknown>) => {
    const { result, error } = await rpc("tools/call", { name, arguments: args });
    if (error) return String(error.message);
    return result.isError ? String(result.content[0].text) : null;
  };

  it.each(Object.entries(TRIMMED))("%s takes %i characters with padding and no more", async (path, max) => {
    const [tool, field] = path.split(".");
    const isImport = tool === "import_from_url";
    const rest = isImport ? { url: "http://localhost/product" } : {};
    const answer = isImport ? "Private addresses are not allowed" : null;
    expect(await refusal(tool, { ...rest, [field]: padded(max) })).toBe(answer);
    expect(await refusal(tool, { ...rest, [field]: padded(max + 1) })).toContain(field);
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
