import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Checkbox } from "~/components/ui/checkbox";
import { Field, FieldLabel } from "~/components/ui/field";
import { fetchCandidates } from "./photo-pattern/fetch-candidates";
import type { PickerBead } from "./types";

/**
 * A Design's Bead source for the palette tools' dialogs (spec #75): every candidate, with no page cap, and the
 * "In stock only" choice, off at first. It fetches when it mounts and when the choice changes, so mount it only while
 * the dialog is open. `beads` is undefined while loading and null when the fetch failed.
 */
export function useBeadSource(designId: string): {
  inStockOnly: boolean;
  setInStockOnly: (inStockOnly: boolean) => void;
  beads: PickerBead[] | null | undefined;
} {
  const [inStockOnly, setInStockOnly] = useState(false);
  const [loaded, setLoaded] = useState<{ inStockOnly: boolean; beads: PickerBead[] | null } | null>(null);

  useEffect(() => {
    let stale = false;
    const done = (beads: PickerBead[] | null) => {
      if (!stale) setLoaded({ inStockOnly, beads });
    };
    fetchCandidates({ designId }, inStockOnly).then(done, () => done(null));
    return () => {
      stale = true;
    };
  }, [designId, inStockOnly]);

  // The list of the other choice is never shown while this one loads.
  return { inStockOnly, setInStockOnly, beads: loaded?.inStockOnly === inStockOnly ? loaded.beads : undefined };
}

/** The "In stock only" row of a palette tool's dialog. Touch: the whole row is 44 px high and toggles. */
export function InStockOnlyFilter({ checked, onCheckedChange }: { checked: boolean; onCheckedChange: (checked: boolean) => void }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <Field orientation="horizontal" touchRow className="w-auto">
      <Checkbox
        className="pointer-coarse:after:-inset-y-3.5"
        id={id}
        checked={checked}
        onCheckedChange={(c) => onCheckedChange(c === true)}
      />
      <FieldLabel htmlFor={id} className="font-normal pointer-coarse:min-h-11">
        {t("designs.palette.inStockOnly")}
      </FieldLabel>
    </Field>
  );
}
