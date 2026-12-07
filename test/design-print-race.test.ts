/**
 * `/designs/:id/print` loader when the design is deleted while the page loads (Phase 5 review, warden). The loader reads
 * the design once, through `designs.legend`; a delete that lands first makes that read `not_found`, and the page must
 * answer 404, not 500. The service is stubbed here because the window is a few milliseconds wide: the stub is the delete.
 */
import { RouterContextProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { sessionContext } from "~/server/session";

vi.mock("~/server/inventory", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/server/inventory")>();
  return {
    ...actual,
    inventory: () => ({
      designs: {
        legend: async () => {
          throw new actual.InventoryError("not_found", "Design not found");
        },
      },
    }),
  };
});

function sessionFor(userId: string) {
  const context = new RouterContextProvider();
  context.set(sessionContext, { user: { id: userId }, session: {} } as never);
  return context;
}

describe("/designs/:id/print loader: a delete that lands during the load", () => {
  it("decision 1 (review): a not_found from the one read is a 404, not a 500", async () => {
    const { loader } = (await import("~/routes/design-print")) as unknown as { loader: (args: unknown) => Promise<unknown> };
    const thrown = await loader({
      params: { id: "gone" },
      context: sessionFor("someone"),
      request: new Request("http://localhost/designs/gone/print"),
    }).then(
      () => null,
      (e: unknown) => e as { status?: number; init?: { status?: number } | null },
    );
    expect(thrown?.init?.status ?? thrown?.status).toBe(404);
  });
});
