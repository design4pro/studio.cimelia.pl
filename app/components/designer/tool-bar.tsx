import {
  BlendIcon,
  CircleIcon,
  EllipsisIcon,
  EraserIcon,
  FlipHorizontal2Icon,
  FlipVertical2Icon,
  HandIcon,
  ListChecksIcon,
  LockIcon,
  PaintBucketIcon,
  PaletteIcon,
  PencilIcon,
  PipetteIcon,
  RectangleHorizontalIcon,
  Rows3Icon,
  SlashIcon,
  SquareDashedIcon,
  SquareDashedMousePointerIcon,
  SquareIcon,
  SquaresSubtractIcon,
  SquaresUniteIcon,
  WandIcon,
  ZoomInIcon,
  ZoomOutIcon,
  type LucideIcon,
} from "lucide-react";
import { Fragment, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { Toggle } from "~/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { PaletteSwatch } from "./palette-swatch";
import type { EditorTool, PaletteView, SelectMode, SelectOp } from "./types";

/**
 * One tool: its icon, its shortcut key (plan §3.15.6; the gradient has none) and how many palette colours it needs
 * (the gradient needs two: it blends the active colour into a second one).
 */
export type ToolSpec = { id: EditorTool; icon: LucideIcon; key: string | null; minColors: 0 | 1 | 2 };

/**
 * Every tool, in rail order, in three groups: painting, shapes, then selecting and moving. The keyboard
 * listener (2b.6) and the shortcuts dialog read the keys from here, so the three never disagree.
 */
export const TOOL_GROUPS: readonly (readonly ToolSpec[])[] = [
  [
    { id: "pencil", icon: PencilIcon, key: "B", minColors: 1 },
    { id: "eraser", icon: EraserIcon, key: "E", minColors: 0 },
    { id: "fill", icon: PaintBucketIcon, key: "G", minColors: 1 },
    { id: "eyedropper", icon: PipetteIcon, key: "I", minColors: 1 },
  ],
  [
    { id: "line", icon: SlashIcon, key: "L", minColors: 1 },
    { id: "rect", icon: SquareIcon, key: "R", minColors: 1 },
    { id: "ellipse", icon: CircleIcon, key: "O", minColors: 1 },
    { id: "gradient", icon: BlendIcon, key: null, minColors: 2 },
  ],
  [
    { id: "select", icon: SquareDashedIcon, key: "V", minColors: 0 },
    { id: "mask", icon: LockIcon, key: "M", minColors: 0 },
    { id: "hand", icon: HandIcon, key: "H", minColors: 0 },
  ],
];
export const TOOLS: readonly ToolSpec[] = TOOL_GROUPS.flat();

/** What a gesture with the select tool picks. */
const SELECT_MODES: readonly { id: SelectMode; icon: LucideIcon }[] = [
  { id: "rows", icon: Rows3Icon },
  { id: "rect", icon: RectangleHorizontalIcon },
  { id: "color", icon: WandIcon },
];
/** What it does to the Selection, and the modifier key that does the same for one gesture. */
const SELECT_OPS: readonly { id: SelectOp; icon: LucideIcon; key: string | null }[] = [
  { id: "replace", icon: SquareDashedMousePointerIcon, key: null },
  { id: "add", icon: SquaresUniteIcon, key: "Shift" },
  { id: "subtract", icon: SquaresSubtractIcon, key: "Alt / ⌥" },
];

/** One of the select tool's two choices, the same in the rail and in "More tools". */
type SelectChoice = {
  name: string;
  value: string;
  onPick: (id: string) => void;
  items: { id: string; icon: LucideIcon; label: string; key: string | null }[];
};

/** The select tool's choices, while it is the tool and there is something to choose. A strand has no rectangle. */
function useSelectChoices({ tool, strand, selectMode, onSelectMode, selectOp, onSelectOp }: ToolBarProps): SelectChoice[] {
  const { t } = useTranslation();
  if (tool !== "select") return [];
  const choices: SelectChoice[] = [];
  if (onSelectMode && selectMode)
    choices.push({
      name: t("designs.editor.selectMode.label"),
      value: selectMode,
      onPick: (id) => onSelectMode(id as SelectMode),
      items: SELECT_MODES.filter(({ id }) => !(strand && id === "rect")).map(({ id, icon }) => ({
        id,
        icon,
        label: t(`designs.editor.selectMode.${strand && id === "rows" ? "beads" : id}`),
        key: null,
      })),
    });
  if (onSelectOp && selectOp)
    choices.push({
      name: t("designs.editor.selectOp.label"),
      value: selectOp,
      onPick: (id) => onSelectOp(id as SelectOp),
      items: SELECT_OPS.map(({ id, icon, key }) => ({ id, icon, key, label: t(`designs.editor.selectOp.${id}`) })),
    });
  return choices;
}

/** The palette has fewer colours than the tool needs: the tool is disabled and the canvas ignores it. */
export function needsMoreColors(tool: EditorTool, colorCount: number): boolean {
  return colorCount < (TOOLS.find((s) => s.id === tool)?.minColors ?? 0);
}

/**
 * Why a tool is disabled, as a translation key, or null when it isn't. One source for the rail tooltip and the
 * visible hint in "More tools" (tooltips don't show on touch).
 */
export function disabledReasonKey(
  tool: EditorTool,
  colorCount: number,
): "designs.editor.addColorFirst" | "designs.editor.addSecondColorFirst" | null {
  if (!needsMoreColors(tool, colorCount)) return null;
  return colorCount === 0 ? "designs.editor.addColorFirst" : "designs.editor.addSecondColorFirst";
}

/** Below lg these sit in the bottom bar; every other tool is in "More tools" (plan §3.15.7). */
const BAR_TOOLS: ReadonlySet<EditorTool> = new Set<EditorTool>(["pencil", "eraser", "fill", "hand"]);

type Panel = "palette" | "stats";

export type ToolBarProps = {
  /** "rail": the tool column at lg and up. "bottom": the bar below lg. Each hides itself at the other size. */
  placement: "rail" | "bottom";
  tool: EditorTool;
  /**
   * Colours in the palette. A tool that needs more is disabled: with none, "Add a colour first"; the gradient with
   * one, "Add a second colour first".
   */
  colorCount: number;
  /** The colour being painted with; undefined when the palette is empty. */
  active: PaletteView | undefined;
  onTool: (tool: EditorTool) => void;
  /** The active-colour swatch, Palette and Materials. Rail: switch the side panel's tab. Bottom: open the sheet. */
  onPanel: (panel: Panel) => void;
  onZoom: (to: "in" | "out") => void;

  // --- 2b options. Each one shows only when its handler is passed (wired in step 2b.6). ---
  /** Mirror while painting (pencil, eraser, line, rectangle, ellipse). */
  symmetry?: { h: boolean; v: boolean };
  onSymmetry?: (next: { h?: boolean; v?: boolean }) => void;
  /** Offer "left ↔ right" (h). False on stringing: one column has nothing to mirror sideways (B3). Default true. */
  mirrorH?: boolean;
  /** Rectangle and ellipse are filled. The toggle shows while one of them is the tool. */
  shapeFilled?: boolean;
  onShapeFilled?: (filled: boolean) => void;
  /** What the select tool picks, and what a gesture does to the Selection. The choices show while it is the tool. */
  selectMode?: SelectMode;
  onSelectMode?: (mode: SelectMode) => void;
  selectOp?: SelectOp;
  onSelectOp?: (op: SelectOp) => void;
  /** A strand: one column, so no rectangle, and its rows are called beads. */
  strand?: boolean;
  /**
   * The colour the gradient ends with (palette index, -1 for none): the picked one or the default (gradientColor2).
   * The picker shows while the gradient is the tool.
   */
  palette?: PaletteView[];
  color2?: number;
  onColor2?: (index: number) => void;
};

/**
 * The editor's tools (plan §3.15.7). Rendered twice by the editor: `placement="rail"` (lg and up: every tool in
 * groups, then the mirror, "filled" and second-colour options, then the active colour) and `placement="bottom"`
 * (below lg: pencil, eraser, fill and hand, a "More tools" menu with the rest and the options, then Palette,
 * Materials and zoom). Every control has a 44 × 44 px hit area on touch screens (`tap-target`, F2).
 */
export function ToolBar(props: ToolBarProps) {
  return props.placement === "rail" ? <ToolRail {...props} /> : <BottomBar {...props} />;
}

function useToolLabel() {
  const { t } = useTranslation();
  return (id: EditorTool) => t(`designs.editor.tools.${id}`);
}

/** Tooltip text for a tool: its name and shortcut, or why it is disabled. */
function ToolTip({ spec, colorCount }: { spec: ToolSpec; colorCount: number }) {
  const { t } = useTranslation();
  const label = useToolLabel();
  const reason = disabledReasonKey(spec.id, colorCount);
  if (reason) return <>{t(reason)}</>;
  return (
    <>
      {label(spec.id)}
      {spec.key && <TipKey>{spec.key}</TipKey>}
    </>
  );
}

/** A key name inside a tooltip (the tooltip is dark on light, so the key is a faint chip of the tooltip text). */
function TipKey({ children }: { children: React.ReactNode }) {
  return (
    <kbd
      data-slot="kbd"
      className="ml-1 inline-flex h-4.5 min-w-4.5 items-center justify-center bg-background/15 px-1 font-sans text-[0.7rem] font-medium"
    >
      {children}
    </kbd>
  );
}

function ToolItems({ specs, colorCount, side }: { specs: readonly ToolSpec[]; colorCount: number; side: "right" | "top" }) {
  const label = useToolLabel();
  return specs.map((spec) => {
    const disabled = needsMoreColors(spec.id, colorCount);
    const Icon = spec.icon;
    return (
      <Tooltip key={spec.id}>
        <TooltipTrigger asChild>
          {/* The span keeps the tooltip working on a disabled tool, which explains why it's disabled. */}
          <span className="inline-flex">
            <ToggleGroupItem value={spec.id} disabled={disabled} aria-label={label(spec.id)} aria-keyshortcuts={spec.key ?? undefined}>
              <Icon />
            </ToggleGroupItem>
          </span>
        </TooltipTrigger>
        <TooltipContent side={side}>
          <ToolTip spec={spec} colorCount={colorCount} />
        </TooltipContent>
      </Tooltip>
    );
  });
}

// --- Rail (lg and up) ---------------------------------------------------------------------------------

function ToolRail(props: ToolBarProps) {
  const {
    tool,
    colorCount,
    active,
    onTool,
    onPanel,
    symmetry,
    onSymmetry,
    mirrorH = true,
    shapeFilled,
    onShapeFilled,
    palette,
    color2 = -1,
    onColor2,
  } = props;
  const { t } = useTranslation();
  const selectChoices = useSelectChoices(props);
  const shapeTool = tool === "rect" || tool === "ellipse";
  const showMirror = !!onSymmetry && !!symmetry;
  const showFilled = !!onShapeFilled && shapeTool;
  const showColor2 = !!onColor2 && !!palette && tool === "gradient";
  return (
    <div className="hidden w-14 shrink-0 flex-col items-center gap-2 overflow-y-auto border-r py-3 [scrollbar-width:thin] lg:flex">
      <ToggleGroup
        type="single"
        size="lg"
        orientation="vertical"
        spacing={1}
        value={tool}
        onValueChange={(v) => v && onTool(v as EditorTool)}
        aria-label={t("designs.editor.tools.label")}
      >
        {TOOL_GROUPS.map((group, g) => (
          <ToolGroupSlot key={g} first={g === 0}>
            <ToolItems specs={group} colorCount={colorCount} side="right" />
          </ToolGroupSlot>
        ))}
      </ToggleGroup>

      {selectChoices.map((choice) => (
        <Fragment key={choice.name}>
          <Separator className="my-1 w-8" />
          <ToggleGroup
            type="single"
            size="lg"
            orientation="vertical"
            spacing={1}
            value={choice.value}
            onValueChange={(v) => v && choice.onPick(v)}
            aria-label={choice.name}
          >
            {choice.items.map(({ id, icon: Icon, label, key }) => (
              <Tooltip key={id}>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <ToggleGroupItem value={id} aria-label={label}>
                      <Icon />
                    </ToggleGroupItem>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="right">
                  {label}
                  {key && <TipKey>{key}</TipKey>}
                </TooltipContent>
              </Tooltip>
            ))}
          </ToggleGroup>
        </Fragment>
      ))}

      {(showMirror || showFilled) && (
        <>
          <Separator className="my-1 w-8" />
          <div className="flex flex-col items-center gap-1">
            {showMirror && (
              <>
                {mirrorH && (
                  <OptionToggle label={t("designs.editor.mirrorH")} pressed={symmetry.h} onPressedChange={(h) => onSymmetry({ h })}>
                    <FlipHorizontal2Icon />
                  </OptionToggle>
                )}
                <OptionToggle label={t("designs.editor.mirrorV")} pressed={symmetry.v} onPressedChange={(v) => onSymmetry({ v })}>
                  <FlipVertical2Icon />
                </OptionToggle>
              </>
            )}
            {showFilled && (
              <OptionToggle label={t("designs.editor.filled")} pressed={!!shapeFilled} onPressedChange={(f) => onShapeFilled(f)}>
                <FilledShapeIcon tool={tool} />
              </OptionToggle>
            )}
          </div>
        </>
      )}

      <Separator className="my-1 w-8" />
      {active ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => onPanel("palette")}
              className="tap-target inline-flex items-center justify-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              aria-label={t("designs.editor.activeColor", { name: active.label })}
            >
              <PaletteSwatch hex={active.hex} symbol={active.symbol} className={cn(tool === "eraser" && "opacity-40")} />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {tool === "eraser" ? t("designs.editor.eraserActive") : t("designs.editor.activeColor", { name: active.label })}
          </TooltipContent>
        </Tooltip>
      ) : null}
      {showColor2 && <SecondColorPicker palette={palette} color2={color2} onColor2={onColor2} side="right" />}
    </div>
  );
}

/** A thin rule between tool groups inside the one toggle group (arrow keys still move through every tool). */
function ToolGroupSlot({ first, children }: { first: boolean; children: React.ReactNode }) {
  return (
    <>
      {!first && <Separator className="mx-auto my-1 w-6" />}
      {children}
    </>
  );
}

function OptionToggle({
  label,
  pressed,
  onPressedChange,
  children,
}: {
  label: string;
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Toggle
          size="lg"
          aria-label={label}
          pressed={pressed}
          onPressedChange={onPressedChange}
          className="tap-target pointer-coarse:min-w-11"
        >
          {children}
        </Toggle>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

/** The "filled" option, drawn as the current shape with a fill. */
function FilledShapeIcon({ tool }: { tool: EditorTool }) {
  const Icon = tool === "ellipse" ? CircleIcon : SquareIcon;
  return <Icon fill="currentColor" fillOpacity={0.35} />;
}

/**
 * The gradient's second colour: a swatch that opens the palette as a grid of swatches. It shows the colour the
 * gradient will use, picked or default; with fewer than two colours there is none, and the swatch is an empty
 * dashed square.
 */
function SecondColorPicker({
  palette,
  color2,
  onColor2,
  side,
}: {
  palette: PaletteView[];
  color2: number;
  onColor2: (index: number) => void;
  side: "right" | "top";
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const entry = color2 >= 0 ? palette[color2] : undefined;
  const name = t("designs.editor.secondColor");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="tap-target inline-flex items-center justify-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              aria-label={entry ? `${name}: ${entry.label}` : name}
            >
              {entry ? (
                <PaletteSwatch hex={entry.hex} symbol={entry.symbol} />
              ) : (
                <span
                  aria-hidden
                  className="inline-flex size-9 items-center justify-center rounded-md border border-dashed border-muted-foreground/60 text-muted-foreground"
                >
                  <BlendIcon className="size-4" />
                </span>
              )}
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side={side}>{entry ? `${name}: ${entry.label}` : name}</TooltipContent>
      </Tooltip>
      <PopoverContent side={side} align="start" className="w-auto max-w-[min(20rem,calc(100vw-2rem))]">
        <p className="px-0.5 text-xs font-medium text-muted-foreground">{name}</p>
        <SwatchGrid
          palette={palette}
          value={color2}
          label={name}
          onPick={(i) => {
            onColor2(i);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** Palette colours as a radio grid of swatches (36 px, 44 px on touch). */
function SwatchGrid({
  palette,
  value,
  label,
  onPick,
}: {
  palette: PaletteView[];
  value: number;
  label: string;
  onPick: (index: number) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid max-h-72 grid-cols-6 gap-1 overflow-y-auto p-0.5 pointer-coarse:grid-cols-5">
      {palette.map((p, i) => (
        <button
          key={p.symbol}
          type="button"
          role="radio"
          aria-checked={i === value}
          aria-label={p.label}
          title={p.label}
          onClick={() => onPick(i)}
          className="tap-target inline-flex items-center justify-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <PaletteSwatch
            hex={p.hex}
            symbol={p.symbol}
            className={cn(i === value && "ring-2 ring-foreground ring-offset-2 ring-offset-popover")}
          />
        </button>
      ))}
    </div>
  );
}

// --- Bottom bar (below lg) -----------------------------------------------------------------------------

function BottomBar(props: ToolBarProps) {
  const {
    tool,
    colorCount,
    active,
    onTool,
    onPanel,
    onZoom,
    symmetry,
    onSymmetry,
    mirrorH = true,
    shapeFilled,
    onShapeFilled,
    palette,
    color2 = -1,
    onColor2,
  } = props;
  const { t } = useTranslation();
  const selectChoices = useSelectChoices(props);
  const label = useToolLabel();
  const barSpecs = TOOLS.filter((s) => BAR_TOOLS.has(s.id));
  const moreSpecs = TOOLS.filter((s) => !BAR_TOOLS.has(s.id));
  // A tool from the menu is active: the menu button shows its icon and looks pressed, like a tool slot.
  const moreActive = moreSpecs.find((s) => s.id === tool);
  const MoreIcon = moreActive?.icon ?? EllipsisIcon;
  const moreLabel = moreActive ? `${t("designs.editor.moreTools")}: ${label(moreActive.id)}` : t("designs.editor.moreTools");
  // Menu items that toggle an option keep the menu open, so mirror H and V can be set in one visit.
  const keepOpen = (e: Event) => e.preventDefault();
  const entry2 = palette && color2 >= 0 ? palette[color2] : undefined;
  // Tooltips don't show on touch, so the menu says in words why a tool or the second colour is disabled.
  // Every disabled tool shares one reason (it depends only on the colour count); the hint sits under the last one.
  const toolsHintId = useId();
  const color2HintId = useId();
  const lastDisabled = moreSpecs.reduce((last, s, i) => (needsMoreColors(s.id, colorCount) ? i : last), -1);
  const toolsReason = lastDisabled >= 0 ? disabledReasonKey(moreSpecs[lastDisabled].id, colorCount) : null;
  // The second colour is the gradient's option, so it needs what the gradient needs.
  const color2Reason = palette ? disabledReasonKey("gradient", palette.length) : null;

  return (
    <div className="flex shrink-0 items-center gap-1 border-t bg-background px-2 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] lg:hidden">
      <ToggleGroup
        type="single"
        size="lg"
        orientation="horizontal"
        spacing={1}
        value={tool}
        onValueChange={(v) => v && onTool(v as EditorTool)}
        aria-label={t("designs.editor.tools.label")}
      >
        <ToolItems specs={barSpecs} colorCount={colorCount} side="top" />
      </ToggleGroup>

      <DropdownMenu modal={false}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-lg"
                aria-label={moreLabel}
                data-active={moreActive ? "" : undefined}
                className="relative data-active:bg-muted"
              >
                <MoreIcon />
                {/* A small corner mark: this button opens more tools. */}
                {moreActive && (
                  <span
                    aria-hidden
                    className="absolute right-1 bottom-1 size-1.5 bg-current opacity-60 [clip-path:polygon(100%_0,100%_100%,0_100%)]"
                  />
                )}
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="top">{moreLabel}</TooltipContent>
        </Tooltip>
        <DropdownMenuContent
          side="top"
          align="start"
          collisionPadding={8}
          className="max-h-[min(32rem,var(--radix-dropdown-menu-content-available-height))] min-w-56"
        >
          <DropdownMenuRadioGroup value={tool} onValueChange={(v) => onTool(v as EditorTool)}>
            {moreSpecs.map((spec, i) => {
              const Icon = spec.icon;
              const disabled = needsMoreColors(spec.id, colorCount);
              return (
                <Fragment key={spec.id}>
                  <DropdownMenuRadioItem value={spec.id} disabled={disabled} aria-describedby={disabled ? toolsHintId : undefined}>
                    <Icon />
                    {label(spec.id)}
                    {spec.key && <DropdownMenuShortcut className="mr-4">{spec.key}</DropdownMenuShortcut>}
                  </DropdownMenuRadioItem>
                  {i === lastDisabled && toolsReason && <MenuHint id={toolsHintId}>{t(toolsReason)}</MenuHint>}
                </Fragment>
              );
            })}
          </DropdownMenuRadioGroup>

          {selectChoices.map((choice) => (
            <Fragment key={choice.name}>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup value={choice.value} onValueChange={choice.onPick} aria-label={choice.name}>
                {choice.items.map(({ id, icon: Icon, label }) => (
                  <DropdownMenuRadioItem key={id} value={id}>
                    <Icon />
                    {label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </Fragment>
          ))}

          {onSymmetry && symmetry && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                {mirrorH && (
                  <DropdownMenuCheckboxItem checked={symmetry.h} onCheckedChange={(h) => onSymmetry({ h })} onSelect={keepOpen}>
                    <FlipHorizontal2Icon />
                    {t("designs.editor.mirrorH")}
                  </DropdownMenuCheckboxItem>
                )}
                <DropdownMenuCheckboxItem checked={symmetry.v} onCheckedChange={(v) => onSymmetry({ v })} onSelect={keepOpen}>
                  <FlipVertical2Icon />
                  {t("designs.editor.mirrorV")}
                </DropdownMenuCheckboxItem>
              </DropdownMenuGroup>
            </>
          )}

          {(onShapeFilled || (onColor2 && palette)) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                {onShapeFilled && (
                  <DropdownMenuCheckboxItem checked={!!shapeFilled} onCheckedChange={(f) => onShapeFilled(f)} onSelect={keepOpen}>
                    <FilledShapeIcon tool={tool} />
                    {t("designs.editor.filled")}
                  </DropdownMenuCheckboxItem>
                )}
                {onColor2 && palette && (
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger disabled={!!color2Reason} aria-describedby={color2Reason ? color2HintId : undefined}>
                      {entry2 ? (
                        <PaletteSwatch hex={entry2.hex} symbol={entry2.symbol} className="size-5 rounded-sm text-[0.6rem]" />
                      ) : (
                        <BlendIcon />
                      )}
                      <span className="truncate">
                        {t("designs.editor.secondColor")}
                        {entry2 && <span className="text-muted-foreground"> · {entry2.label}</span>}
                      </span>
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="max-h-80 w-64 overflow-y-auto">
                      <DropdownMenuRadioGroup value={String(color2)} onValueChange={(v) => onColor2(Number(v))}>
                        {palette.map((p, i) => (
                          <DropdownMenuRadioItem key={p.symbol} value={String(i)}>
                            <PaletteSwatch hex={p.hex} symbol={p.symbol} className="size-6 rounded-sm text-[0.65rem]" />
                            <span className="truncate">{p.label}</span>
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                )}
                {onColor2 && palette && color2Reason && <MenuHint id={color2HintId}>{t(color2Reason)}</MenuHint>}
              </DropdownMenuGroup>
            </>
          )}

          {/* Below sm the zoom buttons don't fit the bar; they live here (pinch zooms too). */}
          <DropdownMenuSeparator className="sm:hidden" />
          <DropdownMenuGroup className="sm:hidden">
            <DropdownMenuItem
              onSelect={(e) => {
                keepOpen(e);
                onZoom("in");
              }}
            >
              <ZoomInIcon />
              {t("designs.editor.zoomIn")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={(e) => {
                keepOpen(e);
                onZoom("out");
              }}
            >
              <ZoomOutIcon />
              {t("designs.editor.zoomOut")}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-6" />
      {/* F2: no min-w-0 here; it would beat tap-target's 44 px min-width when the label is hidden. */}
      <Button
        variant="ghost"
        className="gap-2 px-2"
        onClick={() => onPanel("palette")}
        aria-label={active ? `${t("designs.editor.palette")}: ${active.label}` : t("designs.editor.palette")}
      >
        {active ? <PaletteSwatch hex={active.hex} symbol={active.symbol} className="size-7 text-xs" /> : <PaletteIcon />}
        <span className="hidden truncate min-[420px]:inline">{t("designs.editor.palette")}</span>
      </Button>
      <BarButton label={t("designs.editor.stats")} onClick={() => onPanel("stats")}>
        <ListChecksIcon />
      </BarButton>
      <div className="ml-auto hidden items-center sm:flex">
        <BarButton label={t("designs.editor.zoomOut")} onClick={() => onZoom("out")}>
          <ZoomOutIcon />
        </BarButton>
        <BarButton label={t("designs.editor.zoomIn")} onClick={() => onZoom("in")}>
          <ZoomInIcon />
        </BarButton>
      </div>
    </div>
  );
}

/** A muted line in a menu that explains the disabled item above it; the item points to it with aria-describedby. */
function MenuHint({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} className="pr-2 pb-1.5 pl-7 text-xs text-muted-foreground">
      {children}
    </p>
  );
}

function BarButton({ label, children, ...props }: React.ComponentProps<typeof Button> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" className="shrink-0" aria-label={label} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}
