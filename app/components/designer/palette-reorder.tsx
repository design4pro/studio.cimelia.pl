import { GripVerticalIcon } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";

/** What a Palette row shows while a row is dragged: itself picked up, or the line where the drop would go. */
export type RowDrag = { dragged: boolean; line: "before" | "after" | null };

/** The place among the rows the pointer is at: how many rows have their middle above it (0 to the row count). */
function slotAt(list: HTMLElement | null, y: number): number {
  return Array.from(list?.children ?? []).filter((row) => {
    const { top, height } = row.getBoundingClientRect();
    return top + height / 2 < y;
  }).length;
}

/** Where the entry from `from` ends up when dropped at `slot`: taking it out shifts the places below it up by one. */
const placeFor = (from: number, slot: number) => (slot > from ? slot - 1 : slot);

/**
 * Reorder Palette entries by their drag handle: a pointer drag (mouse, pen or finger), or ↑ and ↓ on the focused
 * handle. `onMove` gets the entry's old and new place, once per move. Without `onMove`, or with one entry, there is
 * no handle. `listRef` goes on the element whose children are the rows, in Palette order.
 */
export function usePaletteReorder(entries: readonly { label: string; symbol: string }[], onMove?: (from: number, to: number) => void) {
  const { t } = useTranslation();
  const listRef = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<{ from: number; slot: number } | null>(null);
  // `n` makes each announcement new, so the same words after an Undo are read again.
  const [said, setSaid] = useState({ n: 0, text: "" });
  const total = entries.length;

  const move = (from: number, to: number) => {
    if (!onMove || to === from || to < 0 || to >= total) return;
    onMove(from, to);
    const text = t("designs.palette.moved", { name: entries[from].label, position: to + 1, total });
    setSaid((s) => ({ n: s.n + 1, text }));
  };

  const handle = (index: number) =>
    onMove && total > 1 ? (
      <Button
        variant="ghost"
        size="icon-sm"
        // `touch-none`: a finger on the handle drags the row instead of scrolling the panel.
        className="shrink-0 cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
        aria-label={t("designs.palette.dragHandle", { name: entries[index].label, symbol: entries[index].symbol })}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDrag({ from: index, slot: index });
        }}
        onPointerMove={(e) => {
          const slot = slotAt(listRef.current, e.clientY);
          setDrag((d) => (d && d.slot !== slot ? { ...d, slot } : d));
        }}
        onPointerUp={(e) => {
          if (!drag) return;
          setDrag(null);
          move(drag.from, placeFor(drag.from, slotAt(listRef.current, e.clientY)));
        }}
        onPointerCancel={() => setDrag(null)}
        onLostPointerCapture={() => setDrag(null)}
        onKeyDown={(e) => {
          if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault(); // or the panel scrolls
          move(index, index + (e.key === "ArrowUp" ? -1 : 1));
        }}
      >
        <GripVerticalIcon />
      </Button>
    ) : null;

  const row = (index: number): RowDrag => {
    if (!drag) return { dragged: false, line: null };
    // No line where a drop would change nothing.
    const moves = placeFor(drag.from, drag.slot) !== drag.from;
    const before = moves && drag.slot === index;
    const after = moves && drag.slot === total && index === total - 1;
    return { dragged: drag.from === index, line: before ? "before" : after ? "after" : null };
  };

  const announcement = (
    <div aria-live="polite" className="sr-only">
      {said.text && <span key={said.n}>{said.text}</span>}
    </div>
  );

  return { listRef, handle, row, announcement };
}
