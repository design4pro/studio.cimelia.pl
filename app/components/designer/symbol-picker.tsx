import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "~/components/ui/popover";
import { SYMBOLS } from "~/lib/beading/palette";
import { cn } from "~/lib/utils";
import { inkFor } from "~/lib/beading/color";
import type { PaletteView } from "./types";

export type SymbolPickerProps = {
  palette: PaletteView[];
  /** The colour whose symbol is being changed. */
  index: number;
  /** A free symbol from `SYMBOLS`; dispatch `setSymbol` (one undo step). */
  onPick: (symbol: string) => void;
  className?: string;
};

/**
 * The chart symbol of one palette colour (plan §3.15.7). The trigger shows the symbol; the popover offers every
 * symbol in `SYMBOLS`. A symbol another colour has is drawn on that colour and can't be picked; hovering or
 * focusing it says which colour has it ("A – used by Black"). 32 px cells with a mouse, 44 px on touch.
 */
export function SymbolPicker({ palette, index, onPick, className }: SymbolPickerProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const entry = palette[index];
  // Symbol → the other colour that has it.
  const owners = useMemo(() => {
    const m = new Map<string, PaletteView>();
    palette.forEach((p, i) => i !== index && m.set(p.symbol, p));
    return m;
  }, [palette, index]);
  if (!entry) return null;
  const triggerLabel = t("designs.palette.symbolFor", { name: entry.label, symbol: entry.symbol });

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setHint(null);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={triggerLabel}
          title={triggerLabel}
          className={cn(
            "tap-target inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-dashed border-foreground/25 font-mono text-sm font-semibold text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-muted aria-expanded:text-foreground",
            className,
          )}
        >
          {entry.symbol}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto max-w-[calc(100vw-1rem)] gap-3 p-3">
        <PopoverHeader>
          <PopoverTitle>{t("designs.palette.symbol")}</PopoverTitle>
          <PopoverDescription className="max-w-[17.75rem] text-xs">{t("designs.palette.symbolHint")}</PopoverDescription>
        </PopoverHeader>
        <div role="radiogroup" aria-label={triggerLabel} className="grid grid-cols-8 gap-1 pointer-coarse:grid-cols-6">
          {SYMBOLS.map((s) => {
            const owner = owners.get(s);
            const current = s === entry.symbol;
            // "A – used by Black": the swatch's accessible name and the hint line under the grid.
            const used = owner ? t("designs.palette.symbolUsedBy", { symbol: s, color: owner.label }) : null;
            const say = () => setHint(used);
            return (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={current}
                aria-disabled={owner ? true : undefined}
                aria-label={used ?? s}
                onClick={() => {
                  if (owner || current) return;
                  onPick(s);
                  setOpen(false);
                }}
                onPointerEnter={say}
                onFocus={say}
                onPointerLeave={() => setHint(null)}
                style={owner ? { backgroundColor: owner.hex, color: inkFor(owner.hex) } : undefined}
                className={cn(
                  "relative inline-flex size-8 items-center justify-center rounded-md font-mono text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:size-11",
                  owner
                    ? "cursor-not-allowed opacity-45"
                    : current
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/60 hover:bg-muted hover:ring-1 hover:ring-foreground/20",
                )}
              >
                {s}
                {owner && (
                  <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-swatch-edge ring-inset" />
                )}
              </button>
            );
          })}
        </div>
        <p aria-hidden className="min-h-4 truncate text-xs text-muted-foreground">
          {hint}
        </p>
      </PopoverContent>
    </Popover>
  );
}
