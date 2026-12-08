import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useFetcher } from "react-router";
import { Card, CardContent } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { Label } from "~/components/ui/label";
import { useFormatDate } from "~/hooks/use-format-date";

/**
 * "Swatch made": the user has beaded a test piece with this bead. Saves as soon as it is ticked or cleared, with a
 * fetcher: `intent=swatch&made=true|false`. The date is the server's, so it shows once the save is back.
 */
export function SwatchMadeField({ swatchMadeAt }: { swatchMadeAt: Date | null }) {
  const { t } = useTranslation();
  const formatDate = useFormatDate();
  const fetcher = useFetcher({ key: "bead-swatch" });
  const dateId = useId();
  const sent = fetcher.formData?.get("made");
  const checked = sent ? sent === "true" : swatchMadeAt != null;
  const date = checked ? swatchMadeAt : null;

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Label className="tap-target gap-3">
          <Checkbox
            checked={checked}
            aria-describedby={date ? dateId : undefined}
            onCheckedChange={(c) => fetcher.submit({ intent: "swatch", made: String(c === true) }, { method: "post" })}
          />
          {t("catalog.swatchMade.label")}
        </Label>
        {date && (
          <span id={dateId} className="text-sm text-muted-foreground tabular-nums">
            {t("catalog.swatchMade.markedOn", { date: formatDate(date, false) })}
          </span>
        )}
      </CardContent>
    </Card>
  );
}
