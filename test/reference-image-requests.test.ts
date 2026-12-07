/**
 * The editor's half of the Reference image upload (ticket #61): what it sends, and which message each refusal gets
 * (story 71). `fetch` is faked.
 */
import { describe, expect, it } from "vitest";
import { removeReference, saveReferencePlacement, uploadReference } from "~/components/designer/reference-image-requests";

const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" });
const placement = { x: 1.5, y: 0, scale: 0.02 };

/** A `fetch` that records its call and answers with `response`. */
function answering(response: Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const send = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return response;
  }) as unknown as typeof fetch;
  return { send, calls };
}

describe("uploadReference", () => {
  it("decision U2: posts the picture and its placement to the design's own upload path", async () => {
    const { send, calls } = answering(Response.json({ ok: true }));

    expect(await uploadReference("d1", jpeg, placement, send)).toBe("ok");

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("/designs/d1/reference-image");
    expect(calls[0].init.method).toBe("POST");
    const form = calls[0].init.body as FormData;
    expect([form.get("x"), form.get("y"), form.get("scale")]).toEqual(["1.5", "0", "0.02"]);
    expect((form.get("image") as File).type).toBe("image/jpeg");
  });

  it.each([
    ["the Worker's plain 413", new Response("Payload Too Large", { status: 413 }), "too_large"],
    ["the route's 413", Response.json({ error: "too_large" }, { status: 413 }), "too_large"],
    ["bytes that are no image", Response.json({ error: "not_image" }, { status: 400 }), "not_image"],
    ["another refusal", Response.json({ error: "invalid" }, { status: 400 }), "failed"],
    ["a design that is gone", Response.json({ error: "not_found" }, { status: 404 }), "failed"],
    ["a sign-in page", new Response("<!doctype html>", { status: 200 }), "failed"],
  ])("story 71: %s reads as %s", async (_name, response, result) => {
    expect(await uploadReference("d1", jpeg, placement, answering(response).send)).toBe(result);
  });

  it("story 71: a network failure reads as failed", async () => {
    const send = (() => Promise.reject(new TypeError("offline"))) as unknown as typeof fetch;

    expect(await uploadReference("d1", jpeg, placement, send)).toBe("failed");
  });
});

describe("saveReferencePlacement", () => {
  const settings = { x: 1.5, y: -2, scale: 0.02, opacity: 0.35, locked: true };

  it("decision 10: posts the settings as JSON to the design's own placement path", async () => {
    const { send, calls } = answering(Response.json({ ok: true }));

    expect(await saveReferencePlacement("d1", settings, send)).toBe("ok");

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("/designs/d1/reference-image/placement");
    expect(calls[0].init.method).toBe("POST");
    expect(new Headers(calls[0].init.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(calls[0].init.body as string)).toEqual(settings);
    expect(calls[0].init.keepalive).toBeFalsy();
  });

  it("decision 10: asks the browser to finish the request when the page is going away", async () => {
    const { send, calls } = answering(Response.json({ ok: true }));

    await saveReferencePlacement("d1", settings, send, { keepalive: true });

    expect(calls[0].init.keepalive).toBe(true);
  });

  it.each([
    ["a picture or design that is gone", Response.json({ error: "not_found" }, { status: 404 }), "refused"],
    ["settings the server will not take", Response.json({ error: "invalid" }, { status: 400 }), "refused"],
    ["a server error", new Response("boom", { status: 500 }), "failed"],
    ["a sign-in page", new Response("<!doctype html>", { status: 200 }), "failed"],
  ])("decision 10: %s reads as %s", async (_name, response, result) => {
    expect(await saveReferencePlacement("d1", settings, answering(response).send)).toBe(result);
  });

  it("decision 10: a network failure reads as failed, to be sent again", async () => {
    const send = (() => Promise.reject(new TypeError("offline"))) as unknown as typeof fetch;

    expect(await saveReferencePlacement("d1", settings, send)).toBe("failed");
  });
});

describe("removeReference", () => {
  it("sends DELETE to the design's own path", async () => {
    const { send, calls } = answering(Response.json({ ok: true }));

    expect(await removeReference("d1", send)).toBe("ok");

    expect(calls.map((c) => [c.url, c.init.method])).toEqual([["/designs/d1/reference-image", "DELETE"]]);
  });
});
