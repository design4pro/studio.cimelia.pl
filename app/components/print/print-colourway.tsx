import { useId } from "react";
import { useTranslation } from "react-i18next";
import { ColourwayStrip, colourwayLabel, type ColourwayOption } from "~/components/designer/colourway-menu";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";

/**
 * The Print page's choice of Colourway (spec #105, story 37), for the screen-only bar beside "Paper". Shows only when
 * the Design has more than one Colourway; the page keeps the choice in the URL (`?colorway=`).
 */
export function PrintColourwayChoice({
  colourways,
  chosen,
  onChoose,
}: {
  /** Every Colourway of the Design, in list order (`orderColourways`). */
  colourways: readonly ColourwayOption[];
  /** Index in `colourways` of the one printed. */
  chosen: number;
  onChoose: (index: number) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  if (colourways.length < 2) return null;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span id={`${id}-label`} className="shrink-0 text-sm text-muted-foreground">
        {t("designs.colourways.label")}
      </span>
      <Select value={String(chosen)} onValueChange={(v) => onChoose(Number(v))}>
        <SelectTrigger aria-labelledby={`${id}-label`} className="max-w-60 min-w-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="start">
          <SelectGroup>
            {colourways.map((c, i) => (
              <SelectItem key={c.name ?? ""} value={String(i)}>
                <ColourwayStrip swatches={c.swatches} />
                <span className="min-w-0 truncate">{colourwayLabel(c.name, t)}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * The printed Colourway's name for the cover, under the Design's name (story 39). The page renders it only when the
 * Design has more than one Colourway, so a printout says which colour set it shows.
 */
export function PrintCoverColourway({ name }: { name: string | null }) {
  const { t } = useTranslation();
  return (
    <p className="-mt-2 text-lg text-balance">
      <span className="text-muted-foreground">{t("designs.colourways.label")}: </span>
      <span className="font-medium">{colourwayLabel(name, t)}</span>
    </p>
  );
}
