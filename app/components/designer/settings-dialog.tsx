import { useTranslation } from "react-i18next";
import { formatDecimalInput } from "~/components/catalog/format";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "~/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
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
  design: Pick<DesignDoc, "name" | "collection" | "wristCm" | "easeCm" | "claspMm" | "cord" | "stitch">;
  onSubmit: (form: FormData) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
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
            {design.stitch === "stringing" && (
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
            <Button type="button" variant="outline" className="tap-target" onClick={() => onOpenChange(false)}>
              {t("designs.settings.cancel")}
            </Button>
            <Button type="submit" className="tap-target">
              {t("designs.settings.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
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
