/**
 * The dialog's requests to `POST /stock-import` (spec #76, tickets #85 and #89), like test/design-import-client.test.ts: `send`
 * stands in for fetch, so no network. The route's own answers are in test/stock-import-route.test.ts.
 */
import { describe, expect, it } from "vitest";
import { requestStockApply, requestStockPreview } from "~/components/stock-import/requests";
import type { StockImportInput } from "~/lib/schemas";

const input: StockImportInput = { mode: "add", brand: "TOHO", rows: [["25C", 5]] };
const preview = { rows: [], counts: { matched: 0, newItems: 0, noChange: 0, unmatched: 0 } };

const answering = (response: () => Response) => {
  const sent: { url: string; init: RequestInit }[] = [];
  const send = (async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    return response();
  }) as unknown as typeof fetch;
  return { send, sent };
};

describe("requestStockPreview", () => {
  it("posts the rows as compact JSON with the preview intent, and returns the preview", async () => {
    const { send, sent } = answering(() => Response.json(preview));
    expect(await requestStockPreview(input, send)).toEqual({ ok: true, preview });
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("/stock-import");
    expect(sent[0].init).toMatchObject({ method: "POST", headers: { "content-type": "application/json" } });
    expect(sent[0].init.body).toBe('{"intent":"preview","mode":"add","brand":"TOHO","rows":[["25C",5]]}');
  });

  it.each([
    ["too_large", () => Response.json({ error: "too_large" }, { status: 413 })],
    ["too_large", () => new Response("Payload Too Large", { status: 413 })],
    ["invalid", () => Response.json({ error: "invalid" }, { status: 400 })],
    ["failed", () => Response.json({ error: "x" }, { status: 500 })],
    ["failed", () => new Response("<html>sign in</html>", { headers: { "content-type": "text/html" } })],
    ["failed", () => Response.json({})],
    [
      "failed",
      () => {
        throw new TypeError("offline");
      },
    ],
  ] as const)("says %s when the answer is not a preview", async (reason, response) => {
    expect(await requestStockPreview(input, answering(response).send)).toEqual({ ok: false, reason });
  });
});

describe("requestStockApply", () => {
  const result = { changed: 1, created: 0, unmatched: [] };

  it("posts the rows it is given with the apply intent, and returns what was done", async () => {
    const { send, sent } = answering(() => Response.json(result));
    expect(await requestStockApply(input, send)).toEqual({ ok: true, result });
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("/stock-import");
    expect(sent[0].init).toMatchObject({ method: "POST", headers: { "content-type": "application/json" } });
    expect(sent[0].init.body).toBe('{"intent":"apply","mode":"add","brand":"TOHO","rows":[["25C",5]]}');
  });

  it.each([
    ["conflict", () => Response.json({ error: "conflict" }, { status: 409 })],
    ["too_large", () => new Response("Payload Too Large", { status: 413 })],
    ["invalid", () => Response.json({ error: "invalid" }, { status: 400 })],
    // Nobody can say whether these wrote anything.
    ["failed", () => Response.json({ error: "x" }, { status: 500 })],
    ["failed", () => new Response("<html>sign in</html>", { headers: { "content-type": "text/html" } })],
    ["failed", () => Response.json({ rows: [], counts: {} })],
    [
      "failed",
      () => {
        throw new TypeError("offline");
      },
    ],
  ] as const)("says %s when the answer is not a result", async (reason, response) => {
    expect(await requestStockApply(input, answering(response).send)).toEqual({ ok: false, reason });
  });
});
