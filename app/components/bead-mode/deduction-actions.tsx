import { InfoIcon, MinusCircleIcon, Undo2Icon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetcher } from "react-router";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import { useFormatDate } from "~/hooks/use-format-date";
import type { BeadUnit } from "~/lib/domain";
import { capMessage } from "~/lib/cap-message";
import { formatNumber, formatQuantity } from "~/lib/format";
import { cn } from "~/lib/utils";
import type { DeductionLines } from "~/server/db/schema";

/** The design's Deduction as the Bead Mode loader gives it: the date as text, whether the design differs, what was taken. */
export type DeductionView = { createdAt: string; differs: boolean; lines: DeductionLines };

export type DeductionActionsProps = {
  designId: string;
  /** How many colours a Deduction would subtract (`designs.materials`): 0 disables the button and says why. */
  subtractable: number;
  deduction: DeductionView | null;
};

type Result = { error?: string };

/**
 * "Subtract from stock" and "Undo" for the bead list (ticket #34, ADR 0001), each behind a confirm dialog. Before a
 * Deduction: the Subtract button, and a plain line instead of a tooltip when nothing could be subtracted (touch has no
 * hover). After: "Subtracted on <date>" (with the name of the Colourway that was subtracted, if it had one), what was
 * taken, the colours that were left out and why, the "differs" note when the design changed since, and Undo.
 * Posts to `/designs/:id/deduction` and `/deduction/undo` with a fetcher, so the page stays put; the loader then reads the
 * list and the Deduction again. Rendered in the side column and in the sheet, so it holds no state the other copy needs.
 */
export function DeductionActions({ designId, subtractable, deduction }: DeductionActionsProps) {
  const { t, i18n } = useTranslation();
  const formatDate = useFormatDate();
  // One fetcher for both: its data is the answer to the last action, so an old refusal never outlives the next success.
  const fetcher = useFetcher<Result>();
  const [confirm, setConfirm] = useState<"subtract" | "undo" | null>(null);
  const busy = fetcher.state !== "idle";
  const base = `/designs/${encodeURIComponent(designId)}/deduction`;
  // The routes only take `application/json` (the cross-site guard), so an action with nothing to send sends `{}`.
  const post = (action: string) => fetcher.submit({}, { method: "post", action, encType: "application/json" });

  const error = fetcher.data?.error ?? null;
  const unitLabel = (unit: BeadUnit) => t(`enums.unit.${unit}`);
  const subtractedOn = ({ createdAt, lines }: DeductionView) => {
    const date = formatDate(createdAt, false);
    return lines.colorwayName ? t("deduction.done.onColorway", { date, name: lines.colorwayName }) : t("deduction.done.on", { date });
  };

  return (
    <div className="flex flex-col gap-3">
      {deduction ? (
        <>
          <div className="flex flex-col gap-1.5 text-sm">
            <p className="font-medium wrap-anywhere">{subtractedOn(deduction)}</p>
            <ul className="flex flex-col gap-0.5 text-muted-foreground tabular-nums">
              {deduction.lines.items.map((line) => (
                <li key={line.itemId}>
                  {t(line.short > 0 ? "deduction.done.lineShort" : "deduction.done.line", {
                    label: line.label,
                    amount: formatQuantity(line.subtracted, line.unit, unitLabel(line.unit), i18n.language),
                    short: formatQuantity(line.short, line.unit, unitLabel(line.unit), i18n.language),
                  })}
                </li>
              ))}
            </ul>
            {deduction.lines.skipped.length > 0 && (
              <ul className="flex flex-col gap-1 text-muted-foreground">
                {deduction.lines.skipped.map((skip) => (
                  <li key={`${skip.beadId ?? "custom"}:${skip.label}`} className="flex items-start gap-1.5">
                    <InfoIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                    <span>
                      <span className="font-medium text-foreground">{skip.label}</span>
                      {skip.code && <span className="font-mono text-xs"> {skip.code}</span>}
                      {": "}
                      {t(`deduction.done.skip.${skip.reason}`)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {deduction.differs && <p className="text-foreground">{t("deduction.done.differs")}</p>}
          </div>
          <Button variant="outline" className="w-full" disabled={busy} aria-busy={busy} onClick={() => setConfirm("undo")}>
            {busy ? <Spinner data-icon="inline-start" /> : <Undo2Icon data-icon="inline-start" />}
            {t("deduction.undo.button")}
          </Button>
        </>
      ) : (
        <>
          <Button
            variant="outline"
            className="w-full"
            disabled={busy || subtractable === 0}
            aria-busy={busy}
            onClick={() => setConfirm("subtract")}
          >
            {busy ? <Spinner data-icon="inline-start" /> : <MinusCircleIcon data-icon="inline-start" />}
            {t("deduction.subtract.button")}
          </Button>
          {/* The reason a disabled button gives always shows. The plain hint gives way from `lg`, where the side column
              shares its height with the list; the confirm dialog says the same. */}
          <p className={cn("text-sm text-muted-foreground", subtractable > 0 && "lg:hidden")}>
            {subtractable === 0 ? t("deduction.subtract.nothing") : t("deduction.subtract.hint")}
          </p>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {capMessage(t, i18n.language, fetcher.data) ??
            t(`deduction.errors.${error === "conflict" || error === "invalid" || error === "not_found" ? error : "failed"}`)}
        </p>
      )}

      <AlertDialog open={confirm === "subtract"} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deduction.subtract.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("deduction.subtract.description", { number: formatNumber(subtractable, i18n.language, 0) })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("deduction.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => post(base)}>{t("deduction.subtract.confirm")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirm === "undo"} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deduction.undo.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deduction.undo.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("deduction.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => post(`${base}/undo`)}>{t("deduction.undo.confirm")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
