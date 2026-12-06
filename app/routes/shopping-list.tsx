// The shopping list page (spec #26, ticket #36, ADR 0002): the catalog beads to buy, with their amounts. The user can
// change an amount, tick a row bought, add a bought row to stock (ticket #37) and remove a row. The markup of the rows
// is in `app/components/shopping-list/`.
import { ShoppingCartIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { data, type ShouldRevalidateFunctionArgs } from "react-router";
import { PageHeader } from "~/components/page-header";
import { ShoppingRow, ShoppingRowAnswers } from "~/components/shopping-list/shopping-row";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "~/components/ui/empty";
import { formInput } from "~/lib/form-input";
import { formObject } from "~/lib/format";
import { pageTitle } from "~/lib/page-title";
import { shoppingUpdateSchema } from "~/lib/schemas";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import type { ShoppingListItem } from "~/server/inventory/shopping";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/shopping-list";

export const meta: Route.MetaFunction = ({ matches }) => [{ title: pageTitle(matches, "shoppingList") }];

export async function loader({ context }: Route.LoaderArgs) {
  const user = requireUser(context);
  return { items: await inventory(getDb(), user.id).shopping.list() };
}

/**
 * RR skips revalidation after a 4xx action by default, yet a finished action still ends any older reload in flight. So a
 * refusal that lands before the reload of a tick just sent threw that reload away, and the row fell back to "To buy"
 * though it was saved as bought. The list reloads after a refusal too.
 */
export function shouldRevalidate({ actionStatus, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  return actionStatus !== undefined && actionStatus >= 400 ? true : defaultShouldRevalidate;
}

/**
 * Intents: `update` (id, quantity), `bought` (id, bought = "true" | "false"), `delete` (id), `stock` (id: add the row's
 * amount to the bead's stock and take the row off; answers `{ ok, stock: { itemId, name, quantity, unit, created } }`).
 * Errors map as on the other routes.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const user = requireUser(context);
  const shopping = inventory(getDb(), user.id).shopping;
  const form = await request.formData();
  const values = formObject(form);
  const id = values.id;
  if (!id) return data({ error: "invalid" }, { status: 400 });
  try {
    switch (values.intent) {
      case "update":
        await shopping.update(id, formInput(shoppingUpdateSchema, values));
        return { ok: true };
      case "bought":
        await shopping.setBought(id, values.bought === "true");
        return { ok: true };
      case "delete":
        await shopping.remove(id);
        return { ok: true };
      case "stock": {
        const { item, created } = await shopping.addBoughtToStock(id);
        return { ok: true, stock: { itemId: item.id, name: item.name, quantity: item.quantity, unit: item.unit, created } };
      }
      default:
        return data({ error: "invalid" }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return data(body, { status });
    }
    throw e;
  }
}

export default function ShoppingList({ loaderData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const open = loaderData.items.filter((i) => !i.bought);
  const bought = loaderData.items.filter((i) => i.bought);
  return (
    <>
      <PageHeader title={t("shoppingList.title")} description={t("shoppingList.description")} />
      {loaderData.items.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShoppingCartIcon />
            </EmptyMedia>
            <EmptyTitle>{t("shoppingList.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{t("shoppingList.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="flex flex-col gap-6">
          {open.length > 0 && <Section title={t("shoppingList.toBuy")} items={open} />}
          {bought.length > 0 && <Section title={t("shoppingList.bought")} items={bought} />}
        </div>
      )}
      {/* Outside the sections, so a row that moves between them keeps its answers (see `ShoppingRowAnswers`). */}
      {loaderData.items.map((item) => (
        <ShoppingRowAnswers key={item.id} id={item.id} />
      ))}
    </>
  );
}

function Section({ title, items }: { title: string; items: readonly ShoppingListItem[] }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="font-heading text-base font-medium">
        {title} <span className="font-normal text-muted-foreground tabular-nums">({items.length})</span>
      </h2>
      <ul className="divide-y rounded-md border">
        {items.map((item) => (
          <ShoppingRow key={item.id} item={item} />
        ))}
      </ul>
    </section>
  );
}
