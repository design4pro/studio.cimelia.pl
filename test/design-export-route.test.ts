/**
 * `GET /designs/:id/export` (spec #42, ticket #46, seam C): the Design file as a download. D1 integration: the loader is
 * called directly with a signed-in context, like test/design-tracker-route.test.ts. The file's content is
 * test/design-export.test.ts and test/design-file.test.ts; this proves the route's own part: the headers, the file name
 * (Polish name to ASCII slug), the body, and who may read.
 *
 * Framing: these Requests are built in JS, so nothing here shows what a browser does with `Content-Disposition`. That the
 * browser saves the file under that name is the e2e test (e2e/tests/design-export.spec.ts).
 */
import { RouterContextProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readDesignFile } from "~/lib/beading/design-file";
import { sessionContext } from "~/server/session";
import { makeBead, makeDesign, makeUser, type U } from "./design-materials-fixtures";

function sessionFor(userId: string) {
  const context = new RouterContextProvider();
  context.set(sessionContext, { user: { id: userId }, session: {} } as never);
  return context;
}
function signedOut() {
  const context = new RouterContextProvider();
  context.set(sessionContext, null);
  return context;
}

type Loader = (args: unknown) => Promise<Response>;
async function exportFor(context: RouterContextProvider, id: string): Promise<Response> {
  const { loader } = (await import("~/routes/design-export")) as unknown as { loader: Loader };
  const request = new Request(`http://localhost/designs/${id}/export`);
  try {
    return await loader({ params: { id }, context, request });
  } catch (e) {
    if (e instanceof Response) return e;
    throw e;
  }
}

beforeAll(async () => {
  await import("~/routes/design-export");
}, 30_000);

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

const red = [{ kind: "custom", hex: "#ff0000", label: "Red" }] as const;

describe("/designs/:id/export", () => {
  it("decision 2, 3: the file is named after the design in ASCII, as an attachment", async () => {
    const d = await makeDesign(alice, [...red], [3], "Zażółć gęślą jaźń 2");

    const res = await exportFor(sessionFor(alice.id), d.id);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="zazolc-gesla-jazn-2.cimelia.json"');
  });

  it("decision 2 (review): the response is never sniffed into another type", async () => {
    const d = await makeDesign(alice, [...red], [3]);

    const res = await exportFor(sessionFor(alice.id), d.id);

    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("decision 4: a name with no letters or digits downloads as design.cimelia.json", async () => {
    const d = await makeDesign(alice, [...red], [3], "•••");

    const res = await exportFor(sessionFor(alice.id), d.id);

    expect(res.headers.get("content-disposition")).toBe('attachment; filename="design.cimelia.json"');
  });

  it("a name that tries to break out of the header still gives a plain slug", async () => {
    const d = await makeDesign(alice, [...red], [3], 'a"; filename="x.exe Set-Cookie: y');

    const res = await exportFor(sessionFor(alice.id), d.id);

    expect(res.headers.get("content-disposition")).toBe('attachment; filename="a-filename-x-exe-set-cookie-y.cimelia.json"');
  });

  it("decision 1: the body is application/json, uncached, and a Design file that reads back", async () => {
    const { bead } = await makeBead(alice, { code: "TR-01" });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [4], "Cuff");

    const res = await exportFor(sessionFor(alice.id), d.id);
    const text = await res.text();

    expect(res.headers.get("content-type")).toBe("application/json");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(text).not.toContain("\n");
    const read = readDesignFile(JSON.parse(text));
    expect(read.ok && read.file.palette[0]).toMatchObject({ kind: "bead", brand: "TOHO", code: "TR-01" });
  });

  it("decision 10: another user's design is a 404 with no file and no download header", async () => {
    const d = await makeDesign(alice, [...red], [3], "Secret");

    const res = await exportFor(sessionFor(bob.id), d.id);

    expect(res.status).toBe(404);
    expect(res.headers.get("content-disposition")).toBeNull();
    expect(await res.text()).not.toContain("Secret");
    expect((await exportFor(sessionFor(alice.id), crypto.randomUUID())).status).toBe(404);
  });

  it("signed out: a redirect to /login", async () => {
    const d = await makeDesign(alice, [...red], [3]);

    const res = await exportFor(signedOut(), d.id);

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/login");
  });
});
