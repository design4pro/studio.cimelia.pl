import { MinusIcon, PlusIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetcher } from "react-router";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "~/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { MOVEMENT_REASONS, type MovementReason, type Unit } from "~/lib/domain";
import { capMessage } from "~/lib/cap-message";
import { stockLimitParams } from "~/lib/format";
import { OptionSelect } from "./option-select";

export function AdjustStockDialog({
  itemName,
  unit,
  packageSize,
  children,
}: {
  itemName: string;
  unit: Unit;
  packageSize: number | null;
  children: React.ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const fetcher = useFetcher<{ ok?: boolean; error?: string }>();
  const [open, setOpen] = useState(false);
  const [direction, setDirection] = useState<"add" | "remove">("add");
  const [reason, setReason] = useState<MovementReason>("purchase");
  const busy = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) setOpen(false);
  }, [fetcher.state, fetcher.data]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <fetcher.Form method="post" className="flex flex-col gap-6">
          <input type="hidden" name="intent" value="adjust" />
          <input type="hidden" name="direction" value={direction} />
          <input type="hidden" name="reason" value={reason} />
          <DialogHeader>
            <DialogTitle>{t("item.adjust")}</DialogTitle>
            <DialogDescription>{itemName}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <ToggleGroup
              type="single"
              variant="outline"
              className="w-full"
              value={direction}
              onValueChange={(v) => {
                if (!v) return;
                setDirection(v as "add" | "remove");
                setReason(v === "add" ? "purchase" : "used");
              }}
            >
              <ToggleGroupItem value="add" className="flex-1">
                <PlusIcon data-icon="inline-start" />
                {t("item.add")}
              </ToggleGroupItem>
              <ToggleGroupItem value="remove" className="flex-1">
                <MinusIcon data-icon="inline-start" />
                {t("item.remove")}
              </ToggleGroupItem>
            </ToggleGroup>
            <div className="grid grid-cols-2 gap-4">
              <Field data-invalid={!!fetcher.data?.error}>
                <FieldLabel htmlFor="delta">
                  {t("item.delta")} ({t(`enums.unit.${unit}`)})
                </FieldLabel>
                <Input
                  id="delta"
                  name="amount"
                  inputMode="decimal"
                  required
                  autoFocus
                  defaultValue={direction === "add" && packageSize ? String(packageSize) : ""}
                  key={direction}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="reason">{t("item.reason")}</FieldLabel>
                <OptionSelect
                  id="reason"
                  value={reason}
                  onValueChange={(v) => setReason(v as MovementReason)}
                  options={MOVEMENT_REASONS.map((r) => ({ value: r, label: t(`enums.reason.${r}`) }))}
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="note">{t("item.note")}</FieldLabel>
              <Input id="note" name="note" />
            </Field>
            {fetcher.data?.error && (
              <FieldError>
                {capMessage(t, i18n.language, fetcher.data) ??
                  t(`item.errors.${fetcher.data.error}` as "item.errors.invalid", stockLimitParams(i18n.language))}
              </FieldError>
            )}
          </FieldGroup>
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {busy && <Spinner data-icon="inline-start" />}
              {t("item.save")}
            </Button>
          </DialogFooter>
        </fetcher.Form>
      </DialogContent>
    </Dialog>
  );
}
