import { InfoIcon, RotateCcwIcon } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useFetcher } from "react-router";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Label } from "~/components/ui/label";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { formatNumber } from "~/lib/format";
import { cn } from "~/lib/utils";
import { geometryValue, rangeText } from "./format";
import type { BeadGeometryView, GeometryField } from "./types";

const ROWS: { field: GeometryField; label: "diameter" | "length" | "hole" | "beadsPerGram"; unit: string }[] = [
  { field: "diameterMm", label: "diameter", unit: "mm" },
  { field: "lengthMm", label: "length", unit: "mm" },
  { field: "holeMm", label: "hole", unit: "mm" },
  { field: "beadsPerGram", label: "beadsPerGram", unit: "/g" },
];

export type GeometryPanelProps = {
  /** `resolveGeometry(bead)`: values in effect, with sources, ranges and uncertain fields. */
  geometry: BeadGeometryView;
  /** `isHeavyFinish(bead.finish)`. Shows a hint about beads per gram. */
  heavyFinish: boolean;
};

/**
 * Four rows: D, H, hole, beads per gram. The input holds only the user's own value; when it is empty the
 * default applies, shown with "≈" (and the research range) under the label and as the placeholder.
 * Submits `intent=geometry` with all four fields; an empty field means "use default".
 * Decimal input may use a comma (Polish): the action should accept "2,5".
 */
export function GeometryPanel({ geometry, heavyFinish }: GeometryPanelProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const fetcher = useFetcher({ key: "bead-geometry" });
  const formRef = useRef<HTMLFormElement>(null);
  const saving = fetcher.state !== "idle";

  const reset = (field: GeometryField) => {
    const input = formRef.current?.elements.namedItem(field);
    if (input instanceof HTMLInputElement) input.value = "";
    formRef.current?.requestSubmit();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("catalog.geometry.title")}</CardTitle>
        <CardDescription>{t("catalog.geometry.approx")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {geometry.match === "none" && (
          <Alert>
            <InfoIcon />
            <AlertDescription>{t("catalog.geometry.noDefault")}</AlertDescription>
          </Alert>
        )}
        <fetcher.Form method="post" ref={formRef} className="flex flex-col">
          <input type="hidden" name="intent" value="geometry" />
          {ROWS.map(({ field, label, unit }, i) => {
            const source = geometry.source[field];
            const custom = source === "custom";
            const name = t(`catalog.geometry.${label}`);
            const range = source === "default" ? rangeText(geometry.ranges[field], locale) : "";
            const meta = [
              source === "default" && `${geometryValue(geometry, field, locale)} ${unit === "mm" ? "mm" : ""}`.trim(),
              range && `(${range})`,
              source === "default" && geometry.uncertain.includes(field) && t("catalog.geometry.uncertain"),
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <div key={field}>
                {i > 0 && <Separator />}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <Label htmlFor={`geometry-${field}`} className="leading-snug">
                      {name}
                    </Label>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
                      {source !== "none" && (
                        <Badge variant={custom ? "secondary" : "outline"}>
                          {custom ? t("catalog.geometry.custom") : t("catalog.geometry.default")}
                        </Badge>
                      )}
                      {meta && <span>{meta}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <InputGroup className="w-28 pointer-coarse:h-11">
                      <InputGroupInput
                        id={`geometry-${field}`}
                        name={field}
                        inputMode="decimal"
                        autoComplete="off"
                        defaultValue={custom && geometry[field] != null ? formatNumber(geometry[field], locale, 3) : ""}
                        aria-label={t("catalog.geometry.override", { field: name })}
                        className="text-right tabular-nums"
                      />
                      <InputGroupAddon align="inline-end" className="text-xs">
                        {unit}
                      </InputGroupAddon>
                    </InputGroup>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      // Hidden (but keeps its space) while the default applies, so the inputs stay aligned.
                      className={cn("tap-target", !custom && "invisible")}
                      aria-label={`${t("catalog.geometry.reset")}: ${name}`}
                      title={t("catalog.geometry.reset")}
                      disabled={saving}
                      onClick={() => reset(field)}
                    >
                      <RotateCcwIcon />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
          <div className="flex items-center justify-between gap-4 pt-2">
            {heavyFinish ? (
              <p className="flex items-start gap-2 text-xs text-muted-foreground">
                <InfoIcon className="mt-px size-3.5 shrink-0" />
                {t("catalog.geometry.heavyFinish")}
              </p>
            ) : (
              <span />
            )}
            <Button type="submit" className="tap-target shrink-0" disabled={saving}>
              {saving && <Spinner data-icon="inline-start" />}
              {t("catalog.actions.save")}
            </Button>
          </div>
        </fetcher.Form>
      </CardContent>
    </Card>
  );
}
