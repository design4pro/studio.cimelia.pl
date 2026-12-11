import { PackagePlusIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useFetcher, useNavigate } from "react-router";
import { toast } from "sonner";
import { ConfirmDelete } from "~/components/confirm-delete";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { capMessage } from "~/lib/cap-message";
import { countParams, formatQuantity, stockLimitParams } from "~/lib/format";
import type { Unit } from "~/lib/domain";
import { cn } from "~/lib/utils";
import type { ShoppingListItem } from "~/server/inventory/shopping";

const ERRORS = ["not_found", "invalid", "conflict"] as const;
const STOCK_ERRORS = ["not_found", "invalid", "duplicate", "conflict", "limit"] as const;

/** What the page's action answers to a `stock` intent. */
type StockAnswer =
  | { ok: true; stock: { itemId: string; name: string; quantity: number; unit: Unit; created: boolean } }
  | { error: string };

/** A refused action (the page's action answers `{ error }`) as a toast; anything else the page does not name is the generic one. */
function useActionError(fetcher: { state: string; data?: unknown }, known: readonly string[] = ERRORS, scope = "shoppingList.errors") {
  const { t, i18n } = useTranslation();
  useEffect(() => {
    if (fetcher.state !== "idle") return;
    const error = fetcher.data && typeof fetcher.data === "object" && "error" in fetcher.data ? fetcher.data.error : null;
    if (typeof error !== "string") return;
    const key = known.includes(error) ? error : "generic";
    const pageMessage = t(`${scope}.${key}` as "shoppingList.errors.generic", stockLimitParams(i18n.language));
    toast.error(capMessage(t, i18n.language, fetcher.data) ?? pageMessage);
  }, [fetcher.state, fetcher.data, known, scope, t, i18n.language]);
}

/** Answers that already got their toast: the effect runs again on the next state change of the same fetcher. */
const toasted = new WeakSet<object>();

/**
 * The success toast of "Add to stock", with an "Open item" link. It fires once the action has answered, whether or not
 * the reload that takes the row off the list has landed: `ShoppingListAnswers` keeps it mounted after the row leaves.
 */
function useStockToast(fetcher: { state: string; data?: StockAnswer }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  useEffect(() => {
    const answer = fetcher.data;
    if (fetcher.state === "submitting" || !answer || !("stock" in answer) || toasted.has(answer)) return;
    toasted.add(answer);
    const { itemId, name, quantity, unit, created } = answer.stock;
    const params = { name, quantity: formatQuantity(quantity, unit, t(`enums.unit.${unit}`), i18n.language) };
    toast.success(t(created ? "shoppingList.toStock.created" : "shoppingList.toStock.added", params), {
      action: { label: t("catalog.actions.openItem"), onClick: () => navigate(`/items/${itemId}`) },
    });
  }, [fetcher.state, fetcher.data, navigate, t, i18n.language]);
}

/** The fetcher keys of one row; the row and `RowAnswers` share them, so both see the same fetchers. */
const fetcherKeys = (id: string) => ({
  bought: `shopping-bought-${id}`,
  quantity: `shopping-quantity-${id}`,
  stock: `shopping-stock-${id}`,
});

/**
 * The toasts for every row's writes, for the whole visit to the page: one `RowAnswers` per row id seen, kept after the
 * row leaves the list. React Router drops a fetcher's answer when its last user unmounts, and a slow device renders an
 * answer and the reload that follows it in one go. So a toast owned by the row was lost twice over: when a tick moved
 * the row from "To buy" to "Bought" (which mounts it afresh), and when the reload took the row off the list (added to
 * stock, or removed in another tab). Here each fetcher stays in use and each answer is toasted once.
 */
export function ShoppingListAnswers({ items }: { items: readonly ShoppingListItem[] }) {
  const [ids, setIds] = useState(() => items.map((item) => item.id));
  // A row that is new on this visit (another tab, a reload) gets its answers too; ids are only ever added.
  const fresh = items.filter((item) => !ids.includes(item.id));
  if (fresh.length > 0) setIds([...ids, ...fresh.map((item) => item.id)]);
  return ids.map((id) => <RowAnswers key={id} id={id} />);
}

function RowAnswers({ id }: { id: string }) {
  const keys = fetcherKeys(id);
  const boughtFetcher = useFetcher({ key: keys.bought });
  const quantityFetcher = useFetcher({ key: keys.quantity });
  useActionError(boughtFetcher);
  useActionError(quantityFetcher);
  const stockFetcher = useFetcher<StockAnswer>({ key: keys.stock });
  useActionError(stockFetcher, STOCK_ERRORS, "shoppingList.toStock.errors");
  useStockToast(stockFetcher);
  return null;
}

/**
 * One row of the shopping list: a tick for bought, the bead, how much to buy (an editable amount in the row's unit
 * with the packs as a hint) and Remove. Each write is its own fetcher, so one row's save never holds up another.
 * A bought row also has "Add to stock" (ticket #37), left of the amount: the amount goes onto the bead's stock item and
 * the row leaves the list.
 */
export function ShoppingRow({ item }: { item: ShoppingListItem }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  // Their answers are toasted by `ShoppingListAnswers`, which the page renders outside the sections.
  const keys = fetcherKeys(item.id);
  const boughtFetcher = useFetcher({ key: keys.bought });
  const quantityFetcher = useFetcher({ key: keys.quantity });
  const stockFetcher = useFetcher<StockAnswer>({ key: keys.stock });
  // The button stays disabled until the list has reloaded, so a second tap never races the first.
  const adding = stockFetcher.state !== "idle";

  // The tick shows what was just sent until the list reloads, so it never flips back and forth.
  const bought = boughtFetcher.formData ? boughtFetcher.formData.get("bought") === "true" : item.bought;
  const quantity = String(item.quantity).replace(".", lang === "pl" ? "," : ".");
  const unit = t(`enums.unit.${item.unit}`);

  return (
    // Phone: the bead on the first line, its controls on a second line under it (from the swatch). From `sm`: one line.
    <li className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 p-3 sm:grid-cols-[auto_auto_minmax(0,1fr)_auto]">
      {/* `after:-inset-3.5`: the checkbox is 16 px; its invisible overlay makes the hit area 44 × 44 px, as on every touch control. */}
      <Checkbox
        checked={bought}
        aria-label={t("shoppingList.markBought", { name: item.name })}
        className="after:-inset-3.5"
        onCheckedChange={(checked) =>
          boughtFetcher.submit({ intent: "bought", id: item.id, bought: String(checked === true) }, { method: "post" })
        }
      />

      <span
        aria-hidden
        className="relative size-7 shrink-0 rounded-md bg-muted ring-1 ring-swatch-edge ring-inset"
        style={item.colorHex ? { backgroundColor: item.colorHex } : undefined}
      />

      <div className={cn("flex min-w-0 flex-col gap-0.5 text-sm", bought && "text-muted-foreground")}>
        <p className={cn("font-medium break-words", bought && "line-through")}>
          {item.name}
          {item.code && <span className="block font-mono text-xs font-normal break-all text-muted-foreground">{item.code}</span>}
        </p>
        {item.sourceDesign && (
          <p className="text-xs text-muted-foreground">
            <Link to={`/designs/${item.sourceDesign.id}`} className="hover:underline">
              {t("shoppingList.forDesign", { name: item.sourceDesign.name })}
            </Link>
          </p>
        )}
      </div>

      {/* "Add to stock" sits first on the controls line (at its left edge on a phone), the amount and Remove at the right
          end, so every row keeps its amount fields in one column. A longer label (Polish) puts the button on a line of
          its own; the amount and Remove never part. */}
      <div className="col-span-full flex flex-wrap items-start justify-end gap-2 sm:col-span-1 sm:col-start-4">
        {bought && (
          <stockFetcher.Form method="post" className="mr-auto sm:mr-0">
            <input type="hidden" name="intent" value="stock" />
            <input type="hidden" name="id" value={item.id} />
            <Button
              type="submit"
              variant="outline"
              disabled={adding}
              aria-busy={adding}
              aria-label={t("shoppingList.toStock.label", { name: item.name })}
            >
              {adding ? <Spinner data-icon="inline-start" /> : <PackagePlusIcon data-icon="inline-start" />}
              {adding ? t("shoppingList.toStock.adding") : t("shoppingList.toStock.button")}
            </Button>
          </stockFetcher.Form>
        )}
        <div className="flex items-start gap-2">
          <div className="flex flex-col items-end gap-0.5">
            {/* Enter sends the amount; so does leaving the field with a changed value (a phone's keyboard has no Enter to hand). */}
            <quantityFetcher.Form method="post" className="flex items-center gap-1.5">
              <input type="hidden" name="intent" value="update" />
              <input type="hidden" name="id" value={item.id} />
              {/* `key`: after the list reloads the field starts again from the stored amount, also when the server rounded it. */}
              <Input
                key={`${item.id}:${item.quantity}`}
                name="quantity"
                defaultValue={quantity}
                inputMode="decimal"
                aria-label={t("shoppingList.quantityLabel", { name: item.name })}
                className="w-20 text-right tabular-nums pointer-coarse:h-11"
                onBlur={(e) => {
                  const field = e.currentTarget;
                  // An Enter that is still being saved has sent this value already.
                  if (!field.form || quantityFetcher.state !== "idle" || field.value.trim() === quantity) return;
                  quantityFetcher.submit(field.form);
                }}
              />
              <span className="w-6 text-sm text-muted-foreground">{unit}</span>
            </quantityFetcher.Form>
            {item.packs != null && item.packs > 0 && (
              <p className="pr-7.5 text-xs text-muted-foreground tabular-nums">{t("shoppingList.packs", countParams(item.packs, lang))}</p>
            )}
          </div>
          <ConfirmDelete
            id={item.id}
            label={t("shoppingList.remove", { name: item.name })}
            description={t("shoppingList.removeDescription", { name: item.name })}
          />
        </div>
      </div>
    </li>
  );
}
