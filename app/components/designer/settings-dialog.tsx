import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatDecimalInput } from "~/components/catalog/format";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "~/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { DEFAULT_WARP_HEX, type LoomLook, toDesignStitch } from "~/lib/domain";
import { HEX, HexInput } from "./hex-input";
import type { DesignDoc } from "./types";

/**
 * Settings (plan §3.12, intent `settings`): name, collection and the sizing inputs. Stitch, beads and the
 * grid size are fixed after create. The route submits the form with a fetcher (`designSettingsSchema`);
 * the editor ignores the revalidated `loaderData` for its grid (plan §3.7).
 */
export function SettingsDialog({
  open,
  onOpenChange,
  design,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  design: Pick<DesignDoc, "name" | "collection" | "wristCm" | "easeCm" | "claspMm" | "cord" | "stitch" | keyof LoomLook>;
  onSubmit: (form: FormData) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  // An unknown stored stitch counts as loom, as in the service.
  const stitch = toDesignStitch(design.stitch);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(new FormData(e.currentTarget));
            onOpenChange(false);
          }}
        >
          <input type="hidden" name="intent" value="settings" />
          <DialogHeader>
            <DialogTitle>{t("designs.settings.title")}</DialogTitle>
            <DialogDescription>{t("designs.settings.description")}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="settings-name">{t("designs.settings.name")}</FieldLabel>
              <Input id="settings-name" name="name" defaultValue={design.name} required maxLength={120} className="pointer-coarse:h-11" />
            </Field>
            <Field>
              <FieldLabel htmlFor="settings-collection">{t("designs.settings.collection")}</FieldLabel>
              <Input
                id="settings-collection"
                name="collection"
                defaultValue={design.collection ?? ""}
                maxLength={80}
                className="pointer-coarse:h-11"
              />
            </Field>
            <div className="grid gap-5 sm:grid-cols-3">
              <Unit
                id="settings-wrist"
                name="wristCm"
                label={t("designs.settings.wrist")}
                unit="cm"
                value={formatDecimalInput(design.wristCm, lang)}
              />
              <Unit
                id="settings-ease"
                name="easeCm"
                label={t("designs.settings.ease")}
                unit="cm"
                value={formatDecimalInput(design.easeCm, lang)}
              />
              <Unit
                id="settings-clasp"
                name="claspMm"
                label={t("designs.settings.clasp")}
                unit="mm"
                value={formatDecimalInput(design.claspMm, lang)}
              />
            </div>
            {stitch === "loom" && <LoomSection loomEnding={design.loomEnding} warpShown={design.warpShown} warpHex={design.warpHex} />}
            {stitch === "stringing" && (
              <Field>
                <FieldLabel htmlFor="settings-cord">{t("designs.settings.cord")}</FieldLabel>
                <Select name="cord" defaultValue={design.cord ?? "wire"}>
                  <SelectTrigger id="settings-cord" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="wire">{t("designs.new.cordWire")}</SelectItem>
                      <SelectItem value="elastic">{t("designs.new.cordElastic")}</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            )}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("designs.settings.cancel")}
            </Button>
            <Button type="submit">{t("designs.settings.save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The loom-only part of the dialog: the Ending (a Select, so it always posts a value), Warps shown, and the Warp colour
 * (always visible, as a Cone ending uses it too). Unchecked checkboxes post nothing, so the state goes out in a hidden `warpShown` field ("true" or "false"). An empty
 * Warp colour posts "" and clears it back to black.
 */
function LoomSection({ loomEnding, warpShown, warpHex }: LoomLook) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(warpShown);
  const [hex, setHex] = useState(warpHex ?? "");
  const hexOk = hex === "" || HEX.test(hex);
  return (
    <FieldSet>
      <FieldLegend variant="label">{t("designs.settings.warpsAndEnding")}</FieldLegend>
      <Field>
        <FieldLabel htmlFor="settings-ending">{t("designs.settings.ending")}</FieldLabel>
        <Select name="loomEnding" defaultValue={loomEnding}>
          <SelectTrigger id="settings-ending" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="square">{t("designs.settings.endingSquare")}</SelectItem>
              <SelectItem value="cone">{t("designs.settings.endingCone")}</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      <input type="hidden" name="warpShown" value={String(shown)} />
      <Field orientation="horizontal" touchRow>
        <Checkbox id="settings-warp-shown" checked={shown} onCheckedChange={(c) => setShown(c === true)} />
        <FieldLabel htmlFor="settings-warp-shown" className="font-normal pointer-coarse:min-h-11">
          {t("designs.settings.warpShown")}
        </FieldLabel>
      </Field>
      <Field data-invalid={!hexOk}>
        <FieldLabel htmlFor="settings-warp-hex">{t("designs.settings.warpHex")}</FieldLabel>
        <HexInput
          id="settings-warp-hex"
          name="warpHex"
          label={t("designs.settings.warpHex")}
          value={hex}
          onChange={setHex}
          valid={hexOk}
          emptyIs={DEFAULT_WARP_HEX}
        />
        {hexOk ? <FieldDescription>{t("designs.settings.warpHexHint")}</FieldDescription> : <FieldError>{t("errors.invalid")}</FieldError>}
      </Field>
    </FieldSet>
  );
}

function Unit({ id, name, label, unit, value }: { id: string; name: string; label: string; unit: string; value: string }) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <InputGroup className="pointer-coarse:h-11">
        <InputGroupInput id={id} name={name} inputMode="decimal" defaultValue={value} />
        <InputGroupAddon align="inline-end">
          <InputGroupText>{unit}</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
    </Field>
  );
}
