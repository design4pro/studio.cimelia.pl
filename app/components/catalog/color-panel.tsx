import { PipetteIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetcher, useSearchParams } from "react-router";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from "~/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "~/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Spinner } from "~/components/ui/spinner";
import { cn } from "~/lib/utils";
import { BeadSwatch } from "./bead-swatch";
import { beadPhotoSrc } from "./format";
import type { ColorSampler, ColorSource } from "./types";

const HEX = /^#?([0-9a-f]{6})$/i;

export type ColorPanelProps = {
  hex: string | null;
  source: ColorSource | null;
  imageKey: string | null;
  beadName: string;
  /** Pass `sampleImageColor` from `~/lib/beading/sample-image.client` (import it lazily, it is browser only). */
  sampler: ColorSampler;
  /** True for `?sample=1` right after an import. Samples once on load and saves with source "photo" when `hex` is empty. */
  autoSample?: boolean;
  /** A line under the colour, on the card's muted footer: the Bead page puts "Swatch made" there. */
  footer?: ReactNode;
};

/**
 * Colour of the bead: big swatch, hex, "Sample from photo", alternatives, picker + hex field.
 * Sampling only fills the picker; the user saves (except the one-time `autoSample`).
 * Saves with a fetcher: `intent=color&colorHex=#rrggbb&colorSource=photo|manual`.
 */
export function ColorPanel({ hex, source, imageKey, beadName, sampler, autoSample = false, footer }: ColorPanelProps) {
  const { t } = useTranslation();
  const fetcher = useFetcher({ key: "bead-color" });
  const [, setParams] = useSearchParams();
  const [draft, setDraft] = useState<{ hex: string | null; source: ColorSource | null }>({ hex, source });
  const [text, setText] = useState((hex ?? "").replace("#", ""));
  const [sampling, setSampling] = useState(false);
  const [failed, setFailed] = useState(false);
  const [alternatives, setAlternatives] = useState<string[]>([]);
  const photo = beadPhotoSrc(imageKey);
  const saving = fetcher.state !== "idle";
  const dirty = draft.hex !== hex || draft.source !== source;

  const choose = (next: string, nextSource: ColorSource) => {
    setDraft({ hex: next.toLowerCase(), source: nextSource });
    setText(next.replace("#", "").toLowerCase());
  };

  const sample = async () => {
    if (!photo) return null;
    setSampling(true);
    setFailed(false);
    try {
      const result = await sampler(photo);
      if (!result || result.usedPixels === 0) {
        setFailed(true);
        return null;
      }
      choose(result.hex, "photo");
      setAlternatives(result.alternatives.filter((a) => a.toLowerCase() !== result.hex.toLowerCase()));
      return result.hex;
    } catch {
      setFailed(true);
      return null;
    } finally {
      setSampling(false);
    }
  };

  // ?sample=1 after an import: sample once, save, drop the parameter.
  const autoRan = useRef(false);
  useEffect(() => {
    if (!autoSample || autoRan.current) return;
    autoRan.current = true;
    const run = async () => {
      if (!hex && photo) {
        const sampled = await sample();
        if (sampled) fetcher.submit({ intent: "color", colorHex: sampled, colorSource: "photo" }, { method: "post" });
      }
      setParams(
        (p) => {
          p.delete("sample");
          return p;
        },
        { replace: true, preventScrollReset: true },
      );
    };
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSample]);

  const swatchLabel = [beadName, draft.hex].filter(Boolean).join(", ");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("catalog.color.title")}</CardTitle>
        {draft.source && draft.hex && (
          <CardAction>
            <Badge variant="outline">{draft.source === "photo" ? t("catalog.color.fromPhoto") : t("catalog.color.manual")}</Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="relative">
          <BeadSwatch hex={draft.hex} imageKey={imageKey} label={swatchLabel} className="aspect-[4/3]" />
          <span className="absolute bottom-2 left-2 rounded-md bg-background/90 px-2 py-0.5 text-xs font-medium tabular-nums">
            {draft.hex ?? t("catalog.color.empty")}
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => void sample()}
            disabled={!photo || sampling}
            aria-describedby={!photo ? "color-no-photo" : undefined}
          >
            {sampling ? <Spinner data-icon="inline-start" /> : <PipetteIcon data-icon="inline-start" />}
            {sampling ? t("catalog.color.sampling") : t("catalog.color.sample")}
          </Button>
          {!photo && (
            <FieldDescription id="color-no-photo" className="text-xs">
              {t("catalog.color.noPhoto")}
            </FieldDescription>
          )}
          {failed && (
            <p role="status" className="text-xs text-destructive">
              {t("catalog.color.sampleFailed")}
            </p>
          )}
        </div>

        {alternatives.length > 0 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-xs text-muted-foreground">{t("catalog.color.alternatives")}</legend>
            <div className="flex flex-wrap gap-2">
              {alternatives.map((alt) => (
                <button
                  key={alt}
                  type="button"
                  aria-label={alt}
                  aria-pressed={draft.hex === alt.toLowerCase()}
                  onClick={() => choose(alt, "photo")}
                  className={cn(
                    "tap-target relative size-9 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    "aria-pressed:ring-2 aria-pressed:ring-foreground aria-pressed:ring-offset-2 aria-pressed:ring-offset-card",
                  )}
                >
                  <BeadSwatch hex={alt} imageKey={null} size="sm" className="absolute inset-0 m-auto" />
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <fetcher.Form method="post" className="flex flex-col gap-3">
          <input type="hidden" name="intent" value="color" />
          <input type="hidden" name="colorHex" value={draft.hex ?? ""} />
          <input type="hidden" name="colorSource" value={draft.source ?? ""} />
          <Field>
            <FieldLabel htmlFor="color-hex">{t("catalog.color.hex")}</FieldLabel>
            <div className="flex gap-2">
              <input
                type="color"
                aria-label={t("catalog.color.pick")}
                value={draft.hex ?? "#000000"}
                onChange={(e) => choose(e.currentTarget.value, "manual")}
                className="tap-target h-8 w-12 shrink-0 cursor-pointer rounded-lg border border-input bg-transparent p-1 [&::-moz-color-swatch]:rounded-sm [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-sm [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
              />
              <InputGroup className="pointer-coarse:h-11">
                <InputGroupAddon>#</InputGroupAddon>
                <InputGroupInput
                  id="color-hex"
                  value={text}
                  maxLength={7}
                  spellCheck={false}
                  autoComplete="off"
                  className="tabular-nums"
                  aria-invalid={text.length > 0 && !HEX.test(text)}
                  onChange={(e) => {
                    const value = e.currentTarget.value.trim();
                    setText(value.replace("#", ""));
                    const m = HEX.exec(value);
                    if (m) setDraft({ hex: `#${m[1].toLowerCase()}`, source: "manual" });
                  }}
                />
              </InputGroup>
            </div>
          </Field>
          <Button type="submit" disabled={!dirty || !draft.hex || saving}>
            {saving && <Spinner data-icon="inline-start" />}
            {t("catalog.actions.save")}
          </Button>
        </fetcher.Form>
      </CardContent>
      {footer && <CardFooter>{footer}</CardFooter>}
    </Card>
  );
}
