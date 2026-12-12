import {
  ClipboardPasteIcon,
  CopyIcon,
  FlipHorizontal2Icon,
  FlipVertical2Icon,
  MinusIcon,
  PlusIcon,
  Repeat2Icon,
  ScissorsIcon,
  SquaresExcludeIcon,
  StampIcon,
  XIcon,
} from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "~/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "~/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "~/components/ui/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "~/components/ui/tooltip";
import { formatNumber } from "~/lib/format";
import type { FlipAxis } from "~/lib/beading/flip";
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
  /** Something has been cut or copied (`state.clipboard` is set) and there is a place to paste it. */
  canPaste: boolean;
  /** Why Paste is blocked here (the stagger or the Fringe), shown above the buttons; null when it is not. */
  pasteHint?: string | null;
  /** The same for Repeat. */
  repeatHint?: string | null;
  onCut: () => void;
  /**
   * Why the Selection cannot be saved as a Stamp: no bead in it, or beads from both body rows and Fringe rows. Disables
   * "Save as stamp" and shows `designs.selection.stampEmpty` or `stampRegion` above the buttons.
   */
  stampBlocked?: "empty" | "region" | null;
  onSaveStamp: () => void;
  onCopy: () => void;
  /** Paste at the selection's top-left cell (⌘V uses the cursor's cell instead; plan §3.15.6). */
  onPaste: () => void;
  onRepeat: (times: number) => void;
  /** Why "Flip top and bottom" is blocked (the Fringe), shown with the other hints; null when it is not. */
  flipHint?: string | null;
  onFlip: (axis: FlipAxis) => void;
  onInvert: () => void;
  onClear: () => void;
  className?: string;
};

/**
 * The selection bar (plan §3.15.7): shows while something is selected, floating over the bottom of the canvas.
 * Whole rows are titled "Rows 3–7" and also offer Repeat (asks how many times). Any other Selection is titled by its
 * size ("Area 4 × 3") or, when not a rectangle, its count ("7 cells"). Both have Cut, Copy, Paste, Flip (a menu of the
 * two directions; a strand has only top to bottom), "Save as stamp", Invert and Clear. In a frame narrower than 48rem
 * the buttons are icons with tooltips; every button is 44 × 44 px on touch.
 * A disabled Paste or Repeat (nothing copied yet, the stagger or the Fringe) has its reason as a line of text above the
 * buttons (visible, not a tooltip, so it reads on touch too), linked to the disabled button.
 */
export function SelectionBar({
  selection: { rows, bounds, rectangle, count },
  stitch,
  canPaste,
  pasteHint = null,
  repeatHint = null,
  onCut,
  stampBlocked = null,
  onSaveStamp,
  onCopy,
  onPaste,
  onRepeat,
  flipHint = null,
  onFlip,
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
  const pasteHintId = useId();
  const repeatHintId = useId();
  const flipHintId = useId();
  const pasteReason = canPaste ? pasteHint : t("designs.editor.selection.pasteEmpty");
  // Row paste and Repeat often give the same reason; it is then said once, and both buttons point at it.
  const describedByRepeat = repeatHint && repeatHint === pasteReason ? pasteHintId : repeatHintId;
  const hints = [
    { id: pasteHintId, text: pasteReason },
    { id: describedByRepeat, text: repeatHint },
    { id: flipHintId, text: flipHint },
  ].filter((h, i, all) => h.text && all.findIndex((other) => other.id === h.id && other.text) === i);
  const stampHintId = useId();

  return (
    <div
      className={cn(
        "flex max-w-full flex-col rounded-xl bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10",
        className,
      )}
    >
      {hints.map((h) => (
        <p key={h.id} id={h.id} className="max-w-md px-3 pt-2 text-xs text-muted-foreground" aria-live="polite">
          {h.text}
        </p>
      ))}
      {stampBlocked && (
        // `w-0 min-w-full`: the hint wraps to the bar's width instead of widening it.
        <p id={stampHintId} className="w-0 min-w-full px-3 pt-2 text-xs text-muted-foreground" aria-live="polite">
          {t(stampBlocked === "empty" ? "designs.selection.stampEmpty" : "designs.selection.stampRegion")}
        </p>
      )}
      {/* Below 480 px the buttons leave no room for the title, so it takes its own line and the separators go. Buttons that still do not fit wrap. */}
      <div
        role="toolbar"
        aria-label={t("designs.editor.selection.label")}
        className="flex max-w-full flex-wrap items-center justify-center gap-1 py-1 pr-1 pl-3 max-[479px]:gap-0.5 max-[479px]:pl-1"
      >
        <span
          className="min-w-0 truncate text-sm font-medium tabular-nums max-[479px]:basis-full max-[479px]:pt-1 max-[479px]:text-center"
          aria-live="polite"
        >
          {title}
        </span>
        <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-5 max-[479px]:hidden" />
        <BarAction label={t("designs.editor.selection.cut")} onClick={onCut}>
          <ScissorsIcon />
        </BarAction>
        <BarAction label={t("designs.editor.selection.copy")} onClick={onCopy}>
          <CopyIcon />
        </BarAction>
        <BarAction
          label={t("designs.editor.selection.paste")}
          onClick={onPaste}
          disabled={!!pasteReason}
          aria-describedby={pasteReason ? pasteHintId : undefined}
        >
          <ClipboardPasteIcon />
        </BarAction>
        {rows && <RepeatAction onRepeat={onRepeat} disabled={!!repeatHint} describedBy={repeatHint ? describedByRepeat : undefined} />}
        <FlipAction
          strand={stitch === "stringing"}
          onFlip={onFlip}
          verticalBlocked={!!flipHint}
          describedBy={flipHint ? flipHintId : undefined}
        />
        <BarAction
          label={t("designs.editor.selection.saveStamp")}
          onClick={onSaveStamp}
          disabled={!!stampBlocked}
          aria-describedby={stampBlocked ? stampHintId : undefined}
        >
          <StampIcon />
        </BarAction>
        <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-5 max-[479px]:hidden" />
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

/** An action with an icon and a tooltip; its text shows too where the canvas frame is wide enough. */
function BarAction({ label, children, ...props }: React.ComponentProps<typeof Button> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* A disabled button gets no pointer events, so the tooltip is on a wrapper. */}
        <span className="inline-flex">
          <Button variant="ghost" className="shrink-0 gap-1.5 px-2" aria-label={label} {...props}>
            {children}
            <span className="hidden @3xl:inline">{label}</span>
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}

/** "Flip": a menu of the two directions, named as the direction the beads move, like the mirror options. */
function FlipAction({
  strand,
  onFlip,
  verticalBlocked,
  describedBy,
}: {
  strand: boolean;
  onFlip: (axis: FlipAxis) => void;
  verticalBlocked: boolean;
  describedBy?: string;
}) {
  const { t } = useTranslation();
  const label = t("designs.editor.selection.flip");
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="shrink-0 gap-1.5 px-2" aria-label={label}>
                <FlipHorizontal2Icon />
                <span className="hidden @3xl:inline">{label}</span>
              </Button>
            </DropdownMenuTrigger>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top">{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent side="top" className="w-auto">
        {/* A strand is one column: it has nothing to flip sideways. */}
        {!strand && (
          <DropdownMenuItem onSelect={() => onFlip("h")}>
            <FlipHorizontal2Icon />
            {t("designs.editor.selection.flipH")}
          </DropdownMenuItem>
        )}
        {/* `aria-disabled`, not `disabled`: the menu skips a disabled item, and then nothing reads why it is blocked. */}
        <DropdownMenuItem
          onSelect={(event) => (verticalBlocked ? event.preventDefault() : onFlip("v"))}
          aria-disabled={verticalBlocked || undefined}
          aria-describedby={describedBy}
          className="aria-disabled:opacity-50"
        >
          <FlipVertical2Icon />
          {t("designs.editor.selection.flipV")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "Repeat": a small popover asking how many times, with − and + steppers. Disabled by the brick row rule. */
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
                <span className="hidden @3xl:inline">{label}</span>
              </Button>
            </PopoverTrigger>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top">{label}</TooltipContent>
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
