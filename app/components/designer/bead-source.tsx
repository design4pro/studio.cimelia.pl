import { type ReactNode, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Checkbox } from "~/components/ui/checkbox";
import { Empty, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import { Field, FieldLabel } from "~/components/ui/field";
import { Skeleton } from "~/components/ui/skeleton";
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

/**
 * The scrolling body of a palette tool's list dialog. `found` is what the tool made of the Bead source: undefined
 * while loading, null when the fetch failed. An empty list shows `empty`; otherwise `children` draws it.
 */
export function BeadSourceBody<T>({
  found,
  empty,
  children,
}: {
  found: readonly T[] | null | undefined;
  empty: string;
  children: (found: readonly T[]) => ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4" aria-busy={found === undefined}>
      {found === null ? (
        <p role="alert" className="text-destructive">
          {t("designs.palette.beadSourceError")}
        </p>
      ) : found === undefined ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-11" />
          ))}
        </div>
      ) : found.length === 0 ? (
        <Empty className="border border-dashed py-10">
          <EmptyHeader>
            <EmptyTitle className="text-sm font-normal text-muted-foreground">{empty}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        children(found)
      )}
    </div>
  );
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
