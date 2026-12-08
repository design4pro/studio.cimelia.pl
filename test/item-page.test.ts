// The edit tab of the Item page. It offers no quantity (stock changes are adjustments with a history), except for a
// stored quantity that is no number, which no adjustment can repair.
import { createElement, type ComponentType, type PropsWithChildren } from "react";
import i18next from "i18next";
import { renderToString } from "react-dom/server";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { createRoutesStub } from "react-router";
import { describe, expect, it, vi } from "vitest";
import resources from "~/locales";
import ItemPage from "~/routes/item";

// A tab that is not picked is not mounted, and there is no DOM here to pick it: every tab's content is rendered.
vi.mock("~/components/ui/tabs", () => {
  const all = ({ children }: PropsWithChildren) => children;
  return { Tabs: all, TabsContent: all, TabsList: all, TabsTrigger: () => null };
});

async function editTab(quantity: number | null) {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ resources, lng: "en", fallbackLng: false, interpolation: { escapeValue: false } });
  const item = { id: "i1", name: "Seed beads", unit: "g", quantity, tags: [], updatedAt: new Date() };
  const loaderData = { item, history: [], categories: [], locations: [], bead: null };
  const Page = ItemPage as unknown as ComponentType<{ loaderData: typeof loaderData }>;
  const Stub = createRoutesStub([{ path: "/", Component: () => createElement(Page, { loaderData }) }]);
  return renderToString(createElement(I18nextProvider, { i18n }, createElement(Stub)));
}

describe("the edit tab of an Item", () => {
  // D1 reads a stored Infinity back as null.
  it("asks for the quantity when the stored one is no number", async () => {
    expect(await editTab(null)).toContain('name="quantity"');
  });

  it.each([0, 5])("offers no quantity for a stored %i", async (quantity) => {
    const html = await editTab(quantity);

    expect(html).toContain('name="minQuantity"');
    expect(html).not.toContain('name="quantity"');
  });
});
