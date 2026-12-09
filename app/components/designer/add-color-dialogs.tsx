import { CheckIcon, SearchIcon } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { BeadSwatch } from "~/components/catalog/bead-swatch";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Empty, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import { Field, FieldError, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { stripControls } from "~/lib/beading/palette";
import { formatQuantity } from "~/lib/format";
import { cn } from "~/lib/utils";
import { returnFocusToPaletteMenu } from "./palette-menu";
import type { PickerBead } from "./types";

export type PickerQuery = { q: string; size: string; showArchived: boolean };

/**
 * "Add bead" (plan §3.12): search the user's catalog and add beads to the palette. It stays open, so
 * several beads can be added in one go; added beads show "Added". The route answers `onSearch` with a
 * fetcher on `/designs/bead-picker?q=&size=&showArchived=`, 250 ms after the last change.
 *
 * With `replacing` it is the picker of Replace (spec #75): one pick goes to `onAdd` and the caller closes it. Beads
 * already in the palette can be picked (the two colours then join); the replaced entry's own Bead cannot.
 */
export function BeadPickerDialog({
  open,
  onOpenChange,
  designSize,
  sizes,
  results,
  addedIds,
  onSearch,
  onAdd,
  replacing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  designSize: string;
  /** Sizes the user's catalog has (from `beads.facets`). */
  sizes: string[];
  results: PickerBead[];
  addedIds: ReadonlySet<string>;
  onSearch: (query: PickerQuery) => void;
  onAdd: (bead: PickerBead) => void;
  /**
   * The Palette entry being replaced: its name, its Bead (null for a Custom colour), and whether a Bead that already
   * has an entry takes this one in (only with one Colourway).
   */
  replacing?: { label: string; beadId: string | null; joins: boolean };
}) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState<PickerQuery>({ q: "", size: designSize, showArchived: false });
  const archivedId = useId();

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => onSearch(query), 250);
    return () => clearTimeout(timer);
  }, [open, query, onSearch]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[min(44rem,calc(100svh-2rem))] flex-col gap-4 sm:max-w-2xl"
        onCloseAutoFocus={replacing ? returnFocusToPaletteMenu : undefined}
      >
        <DialogHeader>
          <DialogTitle>
            {replacing ? t("designs.palette.replaceDialog.title", { name: replacing.label }) : t("designs.palette.pickerTitle")}
          </DialogTitle>
          <DialogDescription>
            {replacing
              ? t(replacing.joins ? "designs.palette.replaceDialog.description" : "designs.palette.replaceDialog.descriptionColourways")
              : t("designs.palette.pickerDescription")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <InputGroup className="pointer-coarse:h-11 sm:flex-1">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              aria-label={t("designs.palette.pickerSearch")}
              placeholder={t("designs.palette.pickerSearch")}
              value={query.q}
              onChange={(e) => setQuery({ ...query, q: e.target.value })}
            />
          </InputGroup>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Select value={query.size || "all"} onValueChange={(v) => setQuery({ ...query, size: v === "all" ? "" : v })}>
              <SelectTrigger aria-label={t("designs.palette.pickerSize")} className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">{t("designs.palette.allSizes")}</SelectItem>
                  {sizes.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {/* Touch: the row is 44 px high; the checkbox's hit area (its ::after, which also spans the gap) and
                the label each fill that height, so a tap anywhere on the row toggles it. */}
            <Field orientation="horizontal" className="w-auto pointer-coarse:min-h-11">
              <Checkbox
                className="pointer-coarse:after:-inset-y-3.5"
                id={archivedId}
                checked={query.showArchived}
                onCheckedChange={(c) => setQuery({ ...query, showArchived: c === true })}
              />
              <FieldLabel htmlFor={archivedId} className="font-normal whitespace-nowrap pointer-coarse:min-h-11">
                {t("designs.palette.showArchived")}
              </FieldLabel>
            </Field>
          </div>
        </div>

        <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4">
          {results.length === 0 ? (
            <Empty className="border border-dashed py-10">
              <EmptyHeader>
                <EmptyTitle className="text-sm font-normal text-muted-foreground">{t("designs.palette.pickerEmpty")}</EmptyTitle>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="grid grid-cols-2 gap-2 pb-1 sm:grid-cols-3">
              {results.map((b) => {
                const added = addedIds.has(b.id);
                const current = replacing?.beadId === b.id;
                const disabled = replacing ? current : added;
                // A Bead already in the palette is only marked while replacing (picking it may join the two colours).
                const inPalette = replacing !== undefined && added && !current;
                const stock = b.stock
                  ? formatQuantity(b.stock.quantity, b.stock.unit, t(`enums.unit.${b.stock.unit}`), i18n.language)
                  : t("designs.stats.noStock");
                return (
                  <li key={b.id} className="min-w-0">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onAdd(b)}
                      className={cn(
                        "flex w-full flex-col overflow-hidden rounded-lg text-left ring-1 ring-foreground/10 outline-none transition-shadow focus-visible:ring-3 focus-visible:ring-ring/50 enabled:hover:ring-foreground/30",
                        disabled && "opacity-70",
                      )}
                    >
                      <span className="relative">
                        <BeadSwatch
                          hex={b.colorHex}
                          imageKey={b.imageKey}
                          className={cn("aspect-[3/2] rounded-none", b.archived && "opacity-45 saturate-50")}
                        />
                        {added && !inPalette && (
                          <Badge className="absolute top-1.5 right-1.5">
                            <CheckIcon data-icon="inline-start" />
                            {t(current ? "designs.palette.replaceDialog.current" : "designs.palette.alreadyAdded")}
                          </Badge>
                        )}
                        {inPalette && (
                          <Badge variant="outline" className="absolute top-1.5 right-1.5 bg-background/90">
                            {t("designs.palette.replaceDialog.inPalette")}
                          </Badge>
                        )}
                        {b.archived && (
                          <Badge variant="outline" className="absolute top-1.5 left-1.5 bg-background/90">
                            {t("designs.palette.archived")}
                          </Badge>
                        )}
                      </span>
                      <span className="flex flex-col gap-0.5 p-2">
                        <span className="truncate text-xs font-medium text-muted-foreground tabular-nums">
                          {[b.code, b.sizeLabel].filter(Boolean).join(" · ")}
                        </span>
                        <span className="truncate text-sm font-medium">{b.name}</span>
                        <span className="truncate text-xs text-muted-foreground tabular-nums">{stock}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button variant={replacing ? "outline" : "default"} onClick={() => onOpenChange(false)}>
            {t(replacing ? "designs.settings.cancel" : "designs.palette.done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A colour like #1a2b3c. */
export const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * The hex colour input of "Custom colour", and of the Warp colour in the settings: a swatch that opens the colour picker,
 * and a text field that adds the leading "#" itself. The caller owns the value and says whether it is `valid`.
 * With `emptyIs`, an empty field is allowed (it means that colour, e.g. black), and the swatch shows that colour.
 */
export function HexInput({
  id,
  name,
  label,
  value,
  onChange,
  valid,
  emptyIs,
}: {
  id: string;
  name?: string;
  /** The swatch's accessible name. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  valid: boolean;
  emptyIs?: string;
}) {
  const shown = value === "" && emptyIs ? emptyIs : value;
  const shownOk = HEX.test(shown);
  return (
    <div className="flex items-center gap-3">
      <label
        className="relative size-11 shrink-0 cursor-pointer overflow-hidden rounded-lg ring-1 ring-swatch-edge ring-inset"
        style={{ backgroundColor: shownOk ? shown : undefined }}
      >
        <span className="sr-only">{label}</span>
        <input
          type="color"
          value={shownOk ? shown : "#000000"}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </label>
      <Input
        id={id}
        name={name}
        value={value}
        placeholder={emptyIs}
        // A form that posts this field is held back by the browser while it is not a colour (an empty one is allowed).
        pattern={name ? "#[0-9a-fA-F]{6}" : undefined}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v === "" && emptyIs ? "" : v.startsWith("#") ? v : `#${v}`);
        }}
        aria-invalid={!valid}
        spellCheck={false}
        className="font-mono uppercase pointer-coarse:h-11"
      />
    </div>
  );
}

/** "Custom colour": a colour and a name, for a bead that isn't in the catalog yet. */
export function CustomColorDialog({
  open,
  onOpenChange,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (color: { hex: string; label: string }) => void;
}) {
  const { t } = useTranslation();
  const [hex, setHex] = useState("#7a5c9e");
  const [label, setLabel] = useState("");
  const [touched, setTouched] = useState(false);
  const hexOk = HEX.test(hex);
  // As the save schema reads it: without control characters, then trimmed.
  const cleaned = stripControls(label).trim();
  const labelOk = cleaned.length > 0 && cleaned.length <= 80;

  useEffect(() => {
    if (open) {
      setLabel("");
      setTouched(false);
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            setTouched(true);
            if (!hexOk || !labelOk) return;
            onAdd({ hex: hex.toLowerCase(), label: cleaned });
            onOpenChange(false);
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("designs.palette.customTitle")}</DialogTitle>
            <DialogDescription>{t("designs.palette.customDescription")}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field data-invalid={!hexOk}>
              <FieldLabel htmlFor="custom-hex">{t("designs.palette.customHex")}</FieldLabel>
              <HexInput id="custom-hex" label={t("designs.palette.customHex")} value={hex} onChange={setHex} valid={hexOk} />
              {!hexOk && <FieldError>{t("errors.invalid")}</FieldError>}
            </Field>
            <Field data-invalid={touched && !labelOk}>
              <FieldLabel htmlFor="custom-label">{t("designs.palette.customLabel")}</FieldLabel>
              <Input
                id="custom-label"
                value={label}
                maxLength={80}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={t("designs.palette.customLabelPlaceholder")}
                aria-invalid={touched && !labelOk}
                className="pointer-coarse:h-11"
              />
              {touched && !labelOk && <FieldError>{t("errors.required")}</FieldError>}
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("designs.settings.cancel")}
            </Button>
            <Button type="submit">{t("designs.palette.customAdd")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
