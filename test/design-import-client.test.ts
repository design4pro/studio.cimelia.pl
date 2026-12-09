/**
 * The browser's half of the Design file import (spec #42, ticket #47): reading the chosen file and posting it as compact
 * JSON. `fetch` is the one boundary, passed in. The dialog and the file input are checked in the browser
 * (e2e/tests/design-import.spec.ts).
 */
import { describe, expect, it } from "vitest";
import { importDesignFile, MAX_FILE_BYTES } from "~/components/designer/import-design";

const text = (value: string) => ({ size: new TextEncoder().encode(value).byteLength, text: async () => value });

type Sent = { url: string; init: RequestInit };
function sender(status: number, body: unknown = {}) {
  const sent: Sent[] = [];
  const send = (async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    return Response.json(body, { status });
  }) as unknown as typeof fetch;
  return { sent, send };
}

describe("importDesignFile", () => {
  it("posts the file as compact JSON to /designs/import, and returns the new design and its unmatched colours", async () => {
    const { sent, send } = sender(200, {
      id: "d1",
      unmatched: [{ symbol: "B", label: "Blue", hex: "#2980b9", brand: "TOHO", code: "TR-08" }],
    });
    const pretty = JSON.stringify({ format: "cimelia-design", version: 1, name: "Cuff" }, null, 2);
    const result = await importDesignFile(text(pretty), send);
    expect(result).toEqual({
      ok: true,
      id: "d1",
      unmatched: [{ symbol: "B", label: "Blue", hex: "#2980b9", brand: "TOHO", code: "TR-08" }],
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("/designs/import");
    expect(sent[0].init.method).toBe("POST");
    expect(new Headers(sent[0].init.headers).get("content-type")).toBe("application/json");
    expect(sent[0].init.body).toBe('{"format":"cimelia-design","version":1,"name":"Cuff"}');
  });

  it("a file that is not JSON is refused before anything is sent", async () => {
    const { sent, send } = sender(200);
    expect(await importDesignFile(text("not json {"), send)).toEqual({ ok: false, reason: "not_json" });
    expect(sent).toHaveLength(0);
  });

  it("a file over the read limit is refused without being read", async () => {
    const { sent, send } = sender(200);
    let read = false;
    const big = {
      size: MAX_FILE_BYTES + 1,
      text: async () => {
        read = true;
        return "{}";
      },
    };
    expect(await importDesignFile(big, send)).toEqual({ ok: false, reason: "too_large" });
    expect(read).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("near miss: a file of exactly the read limit is read", async () => {
    const { send } = sender(200, { id: "d1", unmatched: [] });
    const body = { size: MAX_FILE_BYTES, text: async () => "{}" };
    expect(await importDesignFile(body, send)).toMatchObject({ ok: true });
  });

  it("a file whose compact JSON is over 128 KiB is refused before anything is sent", async () => {
    const { sent, send } = sender(200);
    const value = JSON.stringify({ pad: "x".repeat(128 * 1024) }, null, 1);
    expect(await importDesignFile(text(value), send)).toEqual({ ok: false, reason: "too_large" });
    expect(sent).toHaveLength(0);
  });

  it("the server's 400 comes back as `invalid` with its message", async () => {
    const { send } = sender(400, { error: "invalid", field: "file", message: "version 2: not read" });
    expect(await importDesignFile(text("{}"), send)).toEqual({ ok: false, reason: "invalid", message: "version 2: not read" });
  });

  it("409 is the limit of designs", async () => {
    const { send } = sender(409, { error: "limit" });
    expect(await importDesignFile(text("{}"), send)).toEqual({ ok: false, reason: "limit" });
  });

  it("413 is too large", async () => {
    const { send } = sender(413, { error: "too_large" });
    expect(await importDesignFile(text("{}"), send)).toEqual({ ok: false, reason: "too_large" });
  });

  it('ADR 0009 cap: a 413 for the Design size (field "design") is `design_too_large`, not a file over the limit', async () => {
    const { send } = sender(413, { error: "too_large", field: "design" });
    expect(await importDesignFile(text("{}"), send)).toEqual({ ok: false, reason: "design_too_large" });
    // Near misses: any other field, and an answer that is not JSON, stay `too_large`.
    expect(await importDesignFile(text("{}"), sender(413, { error: "too_large", field: "file" }).send)).toEqual({
      ok: false,
      reason: "too_large",
    });
    const html = (async () => new Response("<html>", { status: 413 })) as unknown as typeof fetch;
    expect(await importDesignFile(text("{}"), html)).toEqual({ ok: false, reason: "too_large" });
  });

  it("any other status, an answer that is not what was promised, or a network failure is `failed`", async () => {
    expect(await importDesignFile(text("{}"), sender(500).send)).toEqual({ ok: false, reason: "failed" });
    expect(await importDesignFile(text("{}"), sender(200, { nothing: true }).send)).toEqual({ ok: false, reason: "failed" });
    const down = (async () => {
      throw new TypeError("network");
    }) as unknown as typeof fetch;
    expect(await importDesignFile(text("{}"), down)).toEqual({ ok: false, reason: "failed" });
  });
});
