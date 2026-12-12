import { ClipboardPasteIcon, CopyIcon, MinusIcon, PlusIcon, Repeat2Icon, SquaresExcludeIcon, XIcon } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "~/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "~/components/ui/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "~/components/ui/tooltip";
import { formatNumber } from "~/lib/format";
import type { SelectionDescription } from "~/lib/beading/selection";
import type { Stitch } from "~/lib/domain";
import { cn } from "~/lib/utils";

/** The most copies one "Repeat" makes; the reducer cuts off anything past the last row anyway. */
const MAX_TIMES = 999;

export type SelectionBarProps = {
  /** The Selection. Whole rows are named by their numbers (shown 1-based), a rectangle by its size, any other by its count. */
  selection: SelectionDescription;
  /** The design's stitch: loom, peyote, brick or stringing. */
  stitch: Stitch;
  /** Something has been copied (`state.clipboard` is set). */
  canPaste: boolean;
  /**
   * Brick only: Paste would move rows by an odd number (`!rules.rowShiftAllowed(pasteRow − clipboard.fromRow)`),
   * which flips the stagger. Disables Paste and shows `designs.selection.brickRowPairs` above the buttons.
   */
  pasteBlocked?: boolean;
  /** Brick only: the selection is an odd number of rows high (`!rules.rowShiftAllowed(height)`). Same effect on Repeat. */
  repeatBlocked?: boolean;
  /** Brick with Fringe: a blocked Paste or Repeat is blocked because it would move rows between the body and the Fringe; the hint says so (`designs.selection.brickFringeRows`). */
  fringeBlocked?: boolean;
  onCopy: () => void;
  /** Paste at the selection's top row (⌘V uses the cursor's row instead; plan §3.15.6). */
  onPaste: () => void;
  onRepeat: (times: number) => void;
  onInvert: () => void;
  onClear: () => void;
  className?: string;
};

/**
 * The selection bar (plan §3.15.7): shows while something is selected, floating over the bottom of the canvas.
 * Whole rows: "Rows 3–7", then Copy, Paste, Repeat (asks how many times), Invert and Clear. Any other Selection: its
 * size ("Area 4 × 3") or, when not a rectangle, its count ("7 cells"), Paste when something is copied, Invert and Clear;
 * copy and Repeat work on whole rows. Below sm the buttons are icons with tooltips; every button is 44 × 44 px on touch.
 * When the brick row-pair rule blocks Paste or Repeat, the button is disabled and the reason shows as a line of
 * text above the buttons (visible, not a tooltip, so it reads on touch too), linked to the disabled buttons.
 */
export function SelectionBar({
  selection: { rows, bounds, rectangle, count },
  stitch,
  canPaste,
  pasteBlocked = false,
  repeatBlocked = false,
  fringeBlocked = false,
  onCopy,
  onPaste,
  onRepeat,
  onInvert,
  onClear,
  className,
}: SelectionBarProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const format = (n: number) => formatNumber(n, lang, 0);
  const title = rows
    ? t(stitch === "stringing" ? "designs.editor.selection.beads" : "designs.editor.selection.rows", {
        from: format(rows.top + 1),
        to: format(rows.bottom + 1),
      })
    : rectangle
      ? t("designs.editor.selection.area", {
          cols: format(bounds.right - bounds.left + 1),
          rows: format(bounds.bottom - bounds.top + 1),
        })
      : t(stitch === "stringing" ? "designs.editor.selection.beadCount" : "designs.editor.selection.cellCount", {
          count,
          number: format(count),
        });
  const hintId = useId();
  const blocked = pasteBlocked || repeatBlocked;

  return (
    <div
      className={cn(
        "flex max-w-full flex-col rounded-xl bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10",
        className,
      )}
    >
      {blocked && (
        <p id={hintId} className="px-3 pt-2 text-xs text-muted-foreground" aria-live="polite">
          {t(fringeBlocked ? "designs.selection.brickFringeRows" : "designs.selection.brickRowPairs")}
        </p>
      )}
      <div
        role="toolbar"
        aria-label={t("designs.editor.selection.label")}
        className="flex max-w-full flex-wrap items-center justify-center gap-1 p-1 sm:flex-nowrap sm:justify-start sm:pl-3"
      >
        {/* Below sm the title takes its own line: beside five 44 px buttons it has no room on a phone. */}
        <span
          className="w-full min-w-0 truncate px-2 pt-0.5 text-center text-sm font-medium tabular-nums sm:w-auto sm:p-0"
          aria-live="polite"
        >
          {title}
        </span>
        {(rows || canPaste) && (
          <>
            <Separator orientation="vertical" className="mx-1 hidden data-[orientation=vertical]:h-5 sm:block" />
            {rows && (
              <BarAction label={t("designs.editor.selection.copy")} onClick={onCopy}>
                <CopyIcon />
              </BarAction>
            )}
            {/* Paste follows ⌘V: rows paste at any Selection's top row, so copied rows offer it here too. */}
            <BarAction
              label={t("designs.editor.selection.paste")}
              onClick={onPaste}
              disabled={!canPaste || pasteBlocked}
              aria-describedby={canPaste && pasteBlocked ? hintId : undefined}
            >
              <ClipboardPasteIcon />
            </BarAction>
            {rows && <RepeatAction onRepeat={onRepeat} disabled={repeatBlocked} describedBy={repeatBlocked ? hintId : undefined} />}
          </>
        )}
        {/* With nothing between the title and Invert, a phone has no use for a rule at the start of the buttons' line. */}
        <Separator
          orientation="vertical"
          className={cn("mx-1 data-[orientation=vertical]:h-5", !(rows || canPaste) && "hidden sm:block")}
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" className="shrink-0" aria-label={t("designs.editor.selection.invert")} onClick={onInvert}>
              <SquaresExcludeIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">{t("designs.editor.selection.invert")}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0"
              aria-label={t("designs.editor.selection.clear")}
              aria-keyshortcuts="Escape"
              onClick={onClear}
            >
              <XIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">{t("designs.editor.selection.clear")}</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}

/** An action with an icon; its text shows from sm up, and is the tooltip below that. */
function BarAction({ label, children, ...props }: React.ComponentProps<typeof Button> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* A disabled button gets no pointer events, so the tooltip is on a wrapper. */}
        <span className="inline-flex">
          <Button variant="ghost" className="shrink-0 gap-1.5 px-2" aria-label={label} {...props}>
            {children}
            <span className="hidden sm:inline">{label}</span>
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="sm:hidden">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/** "Repeat": a small popover asking how many times, with − and + steppers. Disabled by the brick row-pair rule. */
function RepeatAction({
  onRepeat,
  disabled = false,
  describedBy,
}: {
  onRepeat: (times: number) => void;
  disabled?: boolean;
  describedBy?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("1");
  const id = useId();
  const hintId = useId();
  const times = Number(text);
  const valid = /^\d+$/.test(text.trim()) && times >= 1 && times <= MAX_TIMES;
  const step = (by: number) => setText(String(Math.min(MAX_TIMES, Math.max(1, (Number.isInteger(times) ? times : 1) + by))));
  const label = t("designs.editor.selection.repeat");

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setText("1");
      }}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          {/* A disabled button gets no pointer events, so the tooltip is on a wrapper. */}
          <span className="inline-flex">
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                className="shrink-0 gap-1.5 px-2"
                aria-label={label}
                disabled={disabled}
                aria-describedby={describedBy}
              >
                <Repeat2Icon />
                <span className="hidden sm:inline">{label}</span>
              </Button>
            </PopoverTrigger>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" className="sm:hidden">
          {label}
        </TooltipContent>
      </Tooltip>
      <PopoverContent side="top" className="w-64 p-3">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            onRepeat(times);
            setOpen(false);
          }}
        >
          <Field data-invalid={!valid || undefined}>
            <FieldLabel htmlFor={id}>{t("designs.editor.selection.repeatTimes")}</FieldLabel>
            <InputGroup className="pointer-coarse:h-11">
              <InputGroupAddon>
                <InputGroupButton
                  size="icon-xs"
                  aria-label={t("designs.editor.resize.decrease")}
                  onClick={() => step(-1)}
                  disabled={times <= 1}
                >
                  <MinusIcon />
                </InputGroupButton>
              </InputGroupAddon>
              <InputGroupInput
                id={id}
                inputMode="numeric"
                autoComplete="off"
                value={text}
                onChange={(e) => setText(e.target.value)}
                aria-invalid={!valid || undefined}
                aria-describedby={hintId}
                className="text-center tabular-nums"
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  aria-label={t("designs.editor.resize.increase")}
                  onClick={() => step(1)}
                  disabled={times >= MAX_TIMES}
                >
                  <PlusIcon />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <FieldDescription id={hintId} className="text-xs">
              {t("designs.editor.selection.repeatHint")}
            </FieldDescription>
          </Field>
          <Button type="submit" disabled={!valid}>
            <Repeat2Icon data-icon="inline-start" />
            {label}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
