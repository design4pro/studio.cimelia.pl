import type { TFunction } from "i18next";
import { ChevronsUpDownIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { cn } from "~/lib/utils";

/** A Design has one to ten Colourways, the current one included (spec #105, ADR 0008). */
export const MAX_COLOURWAYS = 10;
/** A Colourway's name is trimmed and 1 to 40 characters long. */
export const COLOURWAY_NAME_MAX = 40;

/** One Colourway as the controls show it. `name` is the stored name; only the one unnamed Colourway has `null`. */
export type ColourwayOption = {
  name: string | null;
  /** Its Palette's colours (hex), in Palette order; the first few draw a small strip so the Colourways tell apart. */
  swatches?: readonly string[];
};

/** How many Palette colours the strip shows. The places are shared, so two strips differ exactly where the Colourways do. */
const STRIP_COLOURS = 5;

/** The name to show: the stored name, or the localized default ("Original") for the unnamed Colourway. */
export function colourwayLabel(name: string | null, t: TFunction): string {
  return name ?? t("designs.colourways.original");
}

/** One collation for every language and the server, so the list order never depends on who is looking. */
const NAME_ORDER = new Intl.Collator("pl", { sensitivity: "base", numeric: true });

/**
 * The list order of a Design's Colourways (ticket #107): the unnamed one first, then the named ones by name ("Blue 2"
 * before "Blue 10"), ties broken by the plain text so the order is total. It depends only on the stored names
 * (`colorway_name` and `colorways[].name`), so it is the same after a switch, a save and a reload; the current one is
 * marked, never moved. Returns a new array.
 */
export function orderColourways<T extends { name: string | null }>(colourways: readonly T[]): T[] {
  return [...colourways].sort((a, b) => {
    if (a.name == null || b.name == null) return a.name == null ? (b.name == null ? 0 : -1) : 1;
    return NAME_ORDER.compare(a.name, b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  });
}

export type ColourwayNameError = { kind: "empty" } | { kind: "tooLong"; length: number } | { kind: "taken"; name: string };

/**
 * What is wrong with a name typed for a Colourway, or null. `taken` are the names shown for the other Colourways (the
 * unnamed one's default label included, so two Colourways never look the same); compared trimmed and ignoring case,
 * like the save schema.
 */
export function colourwayNameError(typed: string, taken: readonly string[]): ColourwayNameError | null {
  const name = typed.trim();
  if (name.length === 0) return { kind: "empty" };
  if (name.length > COLOURWAY_NAME_MAX) return { kind: "tooLong", length: name.length };
  const folded = name.toLowerCase();
  const clash = taken.find((other) => other.trim().toLowerCase() === folded);
  return clash ? { kind: "taken", name: clash } : null;
}

/** A small strip of a Colourway's first colours, with the swatch hairline so white and black beads keep an edge. */
export function ColourwayStrip({ swatches, className }: { swatches?: readonly string[]; className?: string }) {
  const shown = (swatches ?? []).slice(0, STRIP_COLOURS);
  return (
    <span aria-hidden className={cn("relative flex h-4 w-7 shrink-0 overflow-hidden rounded-[3px] bg-bead-empty", className)}>
      {shown.map((hex, i) => (
        // Places repeat across Colourways, so the index is the stable key here.
        // biome-ignore lint/suspicious/noArrayIndexKey: a strip place is its index
        <span key={i} className="h-full flex-1" style={{ backgroundColor: hex }} />
      ))}
      <span className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-swatch-edge ring-inset" />
    </span>
  );
}

export type ColourwayMenuProps = {
  /** Every Colourway of the Design, in list order (`orderColourways`). */
  colourways: readonly ColourwayOption[];
  /** Index in `colourways` of the Current colourway. */
  current: number;
  /** Make another Colourway current. */
  onSwitch: (index: number) => void;
  /** Add a Colourway, a copy of the current one, under this name (trimmed, checked). */
  onAdd: (name: string) => void;
  /** Rename the Current colourway (trimmed, checked). */
  onRename: (name: string) => void;
  /** Delete the Current colourway (no confirmation: Undo brings it back). Never called for the last one. */
  onDelete: () => void;
  className?: string;
};

/**
 * The Colourway control at the top of the Palette tab (spec #105, ticket #107): a full-width trigger naming the
 * Current colourway, and a menu to switch, add, rename and delete. Rename and delete act on the current one, which the
 * menu names above them. Disabled items keep their reason readable under the label, because touch has no tooltip.
 */
export function ColourwayMenu({ colourways, current, onSwitch, onAdd, onRename, onDelete, className }: ColourwayMenuProps) {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [dialog, setDialog] = useState<"add" | "rename" | null>(null);
  const labels = colourways.map((c) => colourwayLabel(c.name, t));
  const active = colourways[current];
  const activeLabel = labels[current] ?? "";
  const full = colourways.length >= MAX_COLOURWAYS;
  const last = colourways.length <= 1;

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button ref={triggerRef} variant="outline" className={cn("w-full min-w-0 justify-start", className)}>
            <ColourwayStrip swatches={active?.swatches} />
            <span className="shrink-0 font-normal text-muted-foreground">{t("designs.colourways.label")}</span>
            <span className="min-w-0 truncate">{activeLabel}</span>
            <ChevronsUpDownIcon data-icon="inline-end" className="ml-auto text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-(--radix-dropdown-menu-trigger-width) max-w-[calc(100vw-2rem)] min-w-64">
          <DropdownMenuLabel className="tabular-nums">{t("designs.colourways.count", { number: colourways.length })}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={String(current)} onValueChange={(v) => Number(v) !== current && onSwitch(Number(v))}>
            {colourways.map((c, i) => (
              <DropdownMenuRadioItem key={c.name ?? ""} value={String(i)} className="gap-2.5">
                <ColourwayStrip swatches={c.swatches} />
                <span className={cn("min-w-0 truncate", i === current && "font-medium")}>{labels[i]}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <MenuAction
              icon={PlusIcon}
              label={t("designs.colourways.add")}
              hint={
                full ? t("designs.colourways.full", { number: MAX_COLOURWAYS }) : t("designs.colourways.addHint", { name: activeLabel })
              }
              disabled={full}
              onSelect={() => setDialog("add")}
            />
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="truncate">{activeLabel}</DropdownMenuLabel>
          <DropdownMenuGroup>
            <MenuAction icon={PencilIcon} label={t("designs.colourways.rename")} onSelect={() => setDialog("rename")} />
            <MenuAction
              icon={Trash2Icon}
              label={t("designs.colourways.delete")}
              hint={last ? t("designs.colourways.lastOne") : undefined}
              disabled={last}
              destructive
              onSelect={onDelete}
            />
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <ColourwayNameDialog
        open={dialog != null}
        onOpenChange={(open) => !open && setDialog(null)}
        mode={dialog ?? "add"}
        source={activeLabel}
        // The unnamed one starts empty: its default label is never saved as a name.
        initialName={dialog === "rename" ? (active?.name ?? "") : ""}
        taken={dialog === "rename" ? labels.filter((_, i) => i !== current) : labels}
        onSubmit={(name) => (dialog === "rename" ? onRename(name) : onAdd(name))}
        returnFocusTo={triggerRef}
      />
    </>
  );
}

/** A menu row: icon, label, and an optional muted line under it that stays readable when the row is disabled. */
function MenuAction({
  icon: Icon,
  label,
  hint,
  disabled,
  destructive,
  onSelect,
}: {
  icon: typeof PlusIcon;
  label: string;
  hint?: string;
  disabled?: boolean;
  destructive?: boolean;
  onSelect: () => void;
}) {
  return (
    <DropdownMenuItem
      variant={destructive ? "destructive" : "default"}
      disabled={disabled}
      onSelect={onSelect}
      className={cn("data-disabled:opacity-100 data-disabled:[&>svg]:opacity-50", hint && "items-start [&>svg]:mt-0.5")}
    >
      <Icon />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="group-data-disabled/dropdown-menu-item:opacity-50">{label}</span>
        {hint && <span className="text-xs text-pretty text-muted-foreground">{hint}</span>}
      </span>
    </DropdownMenuItem>
  );
}

export type ColourwayNameDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** "add": name a new Colourway, a copy of `source`. "rename": rename `source`, the Current colourway. */
  mode: "add" | "rename";
  /** The shown name of the Current colourway. */
  source: string;
  /** The field's value when the dialog opens: the stored name to rename, or "" (a new one, or the unnamed one). */
  initialName: string;
  /** The shown names of the other Colourways; a clash with one, ignoring case, is an error. */
  taken: readonly string[];
  /** Called with the trimmed name once it passes `colourwayNameError`; the dialog then closes. */
  onSubmit: (name: string) => void;
  /** A refusal from outside (e.g. the save schema), shown under the field until the name changes. */
  error?: string | null;
  /** Where focus goes when the dialog closes (it opens from a menu that is gone by then). */
  returnFocusTo?: React.RefObject<HTMLElement | null>;
};

/** The small form that names a Colourway, for Add and for Rename. */
export function ColourwayNameDialog({
  open,
  onOpenChange,
  mode,
  source,
  initialName,
  taken,
  onSubmit,
  error,
  returnFocusTo,
}: ColourwayNameDialogProps) {
  const { t } = useTranslation();
  const id = useId();
  const [name, setName] = useState(initialName);
  const [tried, setTried] = useState(false);
  const [outside, setOutside] = useState(error ?? null);

  useEffect(() => {
    if (open) {
      setName(initialName);
      setTried(false);
    }
  }, [open, initialName]);
  useEffect(() => setOutside(error ?? null), [error]);

  const problem = colourwayNameError(name, taken);
  // "Enter a name" waits for a try; a name that is too long or taken shows while typing.
  const shown = problem && (tried || problem.kind !== "empty") ? problem : null;
  const message = shown ? nameErrorText(shown, t) : outside;
  const unchanged = mode === "rename" && name.trim() === initialName;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-md"
        onCloseAutoFocus={(e) => {
          if (!returnFocusTo?.current) return;
          e.preventDefault();
          returnFocusTo.current.focus();
        }}
      >
        <form
          className="flex flex-col gap-6"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (problem || outside) return;
            if (!unchanged) onSubmit(name.trim());
            onOpenChange(false);
          }}
        >
          <DialogHeader>
            <DialogTitle className="break-words">
              {mode === "add" ? t("designs.colourways.dialog.addTitle") : t("designs.colourways.dialog.renameTitle", { name: source })}
            </DialogTitle>
            <DialogDescription>
              {mode === "add"
                ? t("designs.colourways.dialog.addDescription", { name: source })
                : t("designs.colourways.dialog.renameDescription")}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field data-invalid={message ? true : undefined}>
              <FieldLabel htmlFor={`${id}-name`}>{t("designs.colourways.dialog.name")}</FieldLabel>
              <Input
                id={`${id}-name`}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setOutside(null);
                }}
                placeholder={t("designs.colourways.dialog.placeholder")}
                autoComplete="off"
                aria-invalid={message ? true : undefined}
                aria-describedby={`${id}-hint`}
              />
              {message ? (
                <FieldError id={`${id}-hint`}>{message}</FieldError>
              ) : (
                <FieldDescription id={`${id}-hint`}>
                  {t("designs.colourways.dialog.nameHint", { number: COLOURWAY_NAME_MAX })}
                </FieldDescription>
              )}
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("designs.settings.cancel")}
            </Button>
            <Button type="submit">{mode === "add" ? t("designs.colourways.dialog.add") : t("designs.colourways.dialog.rename")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function nameErrorText(error: ColourwayNameError, t: TFunction): string {
  switch (error.kind) {
    case "empty":
      return t("designs.colourways.dialog.errors.empty");
    case "tooLong":
      return t("designs.colourways.dialog.errors.tooLong", { max: COLOURWAY_NAME_MAX, number: error.length });
    case "taken":
      return t("designs.colourways.dialog.errors.taken", { name: error.name });
  }
}
