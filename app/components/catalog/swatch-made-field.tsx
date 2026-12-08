import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useFetcher } from "react-router";
import { Checkbox } from "~/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldLabel } from "~/components/ui/field";
import { useFormatDate } from "~/hooks/use-format-date";

/**
 * "Swatch made": the user has beaded a test piece with this bead. It is a fact about the colour, so the Bead page shows
 * it in the colour card's footer. Saves as soon as it is ticked or cleared, with a fetcher:
 * `intent=swatch&made=true|false`. The date is the server's, so it shows once the save is back; until then (and while
 * unticked) a muted line says what the mark means.
 */
export function SwatchMadeField({ swatchMadeAt }: { swatchMadeAt: Date | null }) {
  const { t } = useTranslation();
  const formatDate = useFormatDate();
  const fetcher = useFetcher({ key: "bead-swatch" });
  const id = useId();
  const sent = fetcher.formData?.get("made");
  const checked = sent ? sent === "true" : swatchMadeAt != null;
  const date = checked ? swatchMadeAt : null;

  return (
    <Field orientation="horizontal" touchRow>
      <Checkbox
        id={id}
        checked={checked}
        aria-describedby={`${id}-note`}
        onCheckedChange={(c) => fetcher.submit({ intent: "swatch", made: String(c === true) }, { method: "post" })}
      />
      <FieldContent>
        <FieldLabel htmlFor={id}>{t("catalog.swatchMade.label")}</FieldLabel>
        <FieldDescription id={`${id}-note`} className="tabular-nums">
          {date ? t("catalog.swatchMade.markedOn", { date: formatDate(date, false) }) : t("catalog.swatchMade.hint")}
        </FieldDescription>
      </FieldContent>
    </Field>
  );
}
