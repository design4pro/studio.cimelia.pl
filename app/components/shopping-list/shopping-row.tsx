import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Link, useFetcher } from "react-router";
import { toast } from "sonner";
import { ConfirmDelete } from "~/components/confirm-delete";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { countParams } from "~/lib/format";
import { cn } from "~/lib/utils";
import type { ShoppingListItem } from "~/server/inventory/shopping";

const ERRORS = ["not_found", "invalid", "conflict"] as const;

/** A refused action (the page's action answers `{ error }`) as a toast; anything else the page does not name is the generic one. */
function useActionError(fetcher: { state: string; data?: unknown }) {
  const { t } = useTranslation();
  useEffect(() => {
    if (fetcher.state !== "idle") return;
    const error = fetcher.data && typeof fetcher.data === "object" && "error" in fetcher.data ? fetcher.data.error : null;
    if (typeof error !== "string") return;
    const key = (ERRORS as readonly string[]).includes(error) ? error : "generic";
    toast.error(t(`shoppingList.errors.${key}` as "shoppingList.errors.generic"));
  }, [fetcher.state, fetcher.data, t]);
}

/**
 * One row of the shopping list: a tick for bought, the bead, how much to buy (an editable amount in the row's unit
 * with the packs as a hint) and Remove. Each write is its own fetcher, so one row's save never holds up another.
 * "Add bought to stock" (ticket #37) is the next action of a bought row and goes in the amount's column.
 */
export function ShoppingRow({ item }: { item: ShoppingListItem }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const boughtFetcher = useFetcher({ key: `shopping-bought-${item.id}` });
  const quantityFetcher = useFetcher({ key: `shopping-quantity-${item.id}` });
  useActionError(boughtFetcher);
  useActionError(quantityFetcher);

  // The tick shows what was just sent until the list reloads, so it never flips back and forth.
  const bought = boughtFetcher.formData ? boughtFetcher.formData.get("bought") === "true" : item.bought;
  const quantity = String(item.quantity).replace(".", lang === "pl" ? "," : ".");
  const unit = t(`enums.unit.${item.unit}`);

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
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

      <div className={cn("flex min-w-0 flex-1 basis-40 flex-col gap-0.5 text-sm", bought && "text-muted-foreground")}>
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

      <div className="ml-auto flex items-center gap-2">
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
              className="w-24 text-right tabular-nums pointer-coarse:h-11"
              onBlur={(e) => {
                const field = e.currentTarget;
                // An Enter that is still being saved has sent this value already.
                if (!field.form || quantityFetcher.state !== "idle" || field.value.trim() === quantity) return;
                quantityFetcher.submit(field.form);
              }}
            />
            <span className="w-8 text-sm text-muted-foreground">{unit}</span>
          </quantityFetcher.Form>
          {item.packs != null && item.packs > 0 && (
            <p className="text-xs text-muted-foreground tabular-nums">{t("shoppingList.packs", countParams(item.packs, lang))}</p>
          )}
        </div>
        <ConfirmDelete
          id={item.id}
          label={t("shoppingList.remove", { name: item.name })}
          description={t("shoppingList.removeDescription", { name: item.name })}
        />
      </div>
    </li>
  );
}
