import { ExternalLinkIcon, InfoIcon, LibraryBigIcon } from "lucide-react";
import {
  createContext,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { ItemThumb } from "~/components/item-thumb";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "~/components/ui/popover";
import { useMinWidthLg } from "~/hooks/use-min-width-lg";
import { type Bead3dDesign, type Bead3dSpec, bead3dSpec, sameBead3dSpec } from "~/lib/beading/bead-3d";
import { cn } from "~/lib/utils";
import { Bead3dView } from "./bead-3d-view";
import { previewFacts } from "./bead-preview-facts";
import { paletteStateLabel, paletteStates, paletteStatus } from "./palette-status";
import { PaletteSwatch } from "./palette-swatch";
import { closePreview, giveFocusBack, isGivingFocusBack, openPreview, openPreviewId, subscribePreview } from "./preview-open";
import type { ColorStat, PaletteView } from "./types";

/** How long the pointer rests on a row before its preview opens: shorter feels twitchy while moving down the list. */
const PREVIEW_OPEN_DELAY_MS = 400;
/** The grace to cross from the row to the preview without it closing. */
const PREVIEW_CLOSE_DELAY_MS = 150;

/** Both links of the preview: plain text with an underline on hover and on keyboard focus. */
const LINK_CLASS = "inline-flex items-center gap-1 underline-offset-4 hover:underline focus-visible:underline";

type Via = "hover" | "button";

type PreviewContext = {
  open: boolean;
  contentId: string;
  infoRef: RefObject<HTMLButtonElement | null>;
  toggle: () => void;
  name: string;
};

const Preview = createContext<PreviewContext | null>(null);

/**
 * A list row (`<li>`) of a Palette colour with a preview popover (issue #149). The preview opens after a short rest of a
 * mouse or pen on the row, or when the keyboard focuses a control in it, and closes on leave, blur and Escape. It opens
 * at once, and stays, from the row's info button (`BeadPreviewButton`), which is the way in on touch, where there is no
 * hover, and for a screen reader. A press anywhere else in the row closes a hover preview, so selecting, dragging and
 * reordering are never in its way, and a touch never opens it by hover, so it cannot fight a drag.
 */
export function BeadPreviewRow({
  entry,
  stat,
  design,
  className,
  children,
}: {
  entry: PaletteView;
  stat: ColorStat | undefined;
  /** The Design's bead size and shape: what the 3D view draws a Bead of an unknown shape or size in. */
  design: Bead3dDesign;
  className?: string;
  children: ReactNode;
}) {
  const contentId = useId();
  // Open when this row is the one the shared state names: opening another row's preview closes this one, pinned or not.
  const open = useSyncExternalStore(
    subscribePreview,
    () => openPreviewId() === contentId,
    () => false,
  );
  const via = useRef<Via | null>(null);
  const closedVia = useRef<Via | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const rowRef = useRef<HTMLLIElement | null>(null);
  const infoRef = useRef<HTMLButtonElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  // The text of the preview, not the dialog: the dialog has an `aria-label`, which would be all a description of it said.
  const textId = `${contentId}-text`;
  // The control of the row the keyboard has focused: the one the open preview describes (it never takes the focus).
  const [described, setDescribed] = useState<HTMLElement | null>(null);

  const cancel = useCallback(() => clearTimeout(timer.current), []);
  useEffect(() => cancel, [cancel]);
  // A row that goes away takes its preview with it.
  useEffect(() => () => closePreview(contentId), [contentId]);
  // Whether the focus was inside this row's card at the moment another row's preview replaced it. The store tells every row
  // before React re-renders, while the card is still in the page, so `document.activeElement` is still the user's.
  const focusWasInCard = useRef(false);
  useEffect(
    () =>
      subscribePreview(() => {
        const mine = openPreviewId() === contentId;
        focusWasInCard.current = !mine && (contentRef.current?.contains(document.activeElement) ?? false);
      }),
    [contentId],
  );
  // Another row's preview replaced this one: nothing of the pin is left, and the focus stays where the user put it.
  useEffect(() => {
    if (!open && via.current != null) {
      via.current = null;
      closedVia.current = null;
    }
  }, [open]);

  // A preview opened by focus is not announced by itself: the focus stays where it is. `aria-describedby` makes a screen
  // reader read the preview after the control's name, and is taken off again when it closes or the focus moves on.
  useEffect(() => {
    if (!open || !described) return;
    const ids = () => (described.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean);
    described.setAttribute("aria-describedby", [...ids(), textId].join(" "));
    return () => {
      const rest = ids().filter((id) => id !== textId);
      if (rest.length) described.setAttribute("aria-describedby", rest.join(" "));
      else described.removeAttribute("aria-describedby");
    };
  }, [open, described, textId]);

  const setOpen = useCallback(
    (next: boolean, how: Via | null = null) => {
      if (!next) {
        closedVia.current = via.current;
        via.current = null;
        closePreview(contentId);
      } else {
        if (via.current == null) via.current = how;
        openPreview(contentId);
      }
    },
    [contentId],
  );

  const scheduleOpen = (next: boolean, delay: number) => {
    cancel();
    timer.current = setTimeout(() => setOpen(next, "hover"), delay);
  };
  /** Hover and focus opened it; a pinned one (from the info button) stays until it is dismissed. */
  const pinned = () => via.current === "button";

  const toggle = () => {
    cancel();
    if (open && pinned()) {
      setOpen(false);
    } else if (open) {
      // Opened by hover: the click pins it, and the focus goes in, as for a preview opened from the button.
      via.current = "button";
      contentRef.current?.focus();
    } else {
      setOpen(true, "button");
    }
  };

  /** The 3D toggle pins the preview as the info button does, so it cannot close under the user while the 3D view loads. */
  const pin = () => {
    cancel();
    if (open) via.current = "button";
  };

  const onPointerEnter = (e: PointerEvent) => {
    // Touch has no hover; a held button means a drag is going on, over rows it passes.
    if (e.pointerType === "touch" || e.buttons !== 0 || pinned()) return;
    scheduleOpen(true, PREVIEW_OPEN_DELAY_MS);
  };
  const onPointerLeave = (e: PointerEvent) => {
    if (e.pointerType === "touch" || pinned()) return;
    scheduleOpen(false, PREVIEW_CLOSE_DELAY_MS);
  };
  const onPointerDown = (e: PointerEvent) => {
    if (pinned() || (e.target as Element).closest("[data-preview-trigger]")) return;
    cancel();
    if (open) setOpen(false);
  };
  const onFocus = (e: FocusEvent) => {
    if (isGivingFocusBack() || pinned() || !isKeyboardFocus(e.target)) return;
    setDescribed(e.target as HTMLElement);
    scheduleOpen(true, PREVIEW_OPEN_DELAY_MS);
  };
  const onBlur = (e: FocusEvent<HTMLLIElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDescribed(null);
    if (!pinned()) scheduleOpen(false, PREVIEW_CLOSE_DELAY_MS);
  };

  // To the left of the side column on `lg` (never over the rows), above the row in the bottom sheet below it.
  const side = useMinWidthLg() === false ? "top" : "left";

  return (
    <Preview.Provider value={{ open, contentId, infoRef, toggle, name: entry.label }}>
      <Popover open={open} onOpenChange={(next) => setOpen(next)}>
        <PopoverAnchor asChild>
          <li
            ref={rowRef}
            className={className}
            onPointerEnter={onPointerEnter}
            onPointerLeave={onPointerLeave}
            onPointerDownCapture={onPointerDown}
            onFocus={onFocus}
            onBlur={onBlur}
          >
            {children}
          </li>
        </PopoverAnchor>
        <PopoverContent
          ref={contentRef}
          id={contentId}
          side={side}
          align="start"
          collisionPadding={8}
          aria-label={entry.label}
          data-preview
          className="max-h-(--radix-popover-content-available-height) w-72 max-w-[calc(100vw-1rem)] gap-0 overflow-y-auto p-0"
          onPointerEnter={cancel}
          onPointerLeave={(e) => {
            if (e.pointerType !== "touch" && !pinned()) scheduleOpen(false, PREVIEW_CLOSE_DELAY_MS);
          }}
          // Hover and focus opened it without taking the focus; the info button moves it in and back. To the card itself, not
          // to the first control in it (the 3D toggle, which Radix would pick), so the way in reads the card first.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            if (pinned()) contentRef.current?.focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            // Pinned and then closed, by its own dismissal (Escape, the button) or because another row's preview opened
            // (the focus was in this card): the focus goes back to the button, but only when it is now nowhere (the card
            // took it with it). A focus the user put elsewhere, or the new card took, stays.
            const nowhere = !document.activeElement || document.activeElement === document.body;
            if ((closedVia.current === "button" || focusWasInCard.current) && nowhere) giveFocusBack(infoRef.current);
            closedVia.current = null;
            focusWasInCard.current = false;
          }}
          // The info button is the trigger: its own press must not count as "outside" and close it before the click toggles it.
          onPointerDownOutside={(e) => {
            if (infoRef.current?.contains(e.target as Node)) e.preventDefault();
          }}
          onFocusOutside={(e) => {
            // A hover preview stays while the focus is in the row it belongs to, and while another row's closed preview
            // gives its focus back to its button.
            if (isGivingFocusBack()) return e.preventDefault();
            if (!pinned() && e.target instanceof Node && rowRef.current?.contains(e.target)) e.preventDefault();
          }}
        >
          <PreviewBody entry={entry} stat={stat} textId={textId} design={design} onPin={pin} />
        </PopoverContent>
      </Popover>
    </Preview.Provider>
  );
}

/** The row's info button: opens the preview and keeps it open, for touch and for a screen reader. */
export function BeadPreviewButton() {
  const { t } = useTranslation();
  const preview = useContext(Preview);
  if (!preview) return null;
  return (
    <Button
      ref={preview.infoRef}
      type="button"
      variant="ghost"
      size="icon-sm"
      data-preview-trigger
      className="shrink-0 text-muted-foreground opacity-70 group-hover/row:opacity-100 hover:text-foreground aria-expanded:opacity-100"
      aria-label={t("designs.preview.open", { name: preview.name })}
      aria-haspopup="dialog"
      aria-expanded={preview.open}
      aria-controls={preview.open ? preview.contentId : undefined}
      onClick={preview.toggle}
    >
      <InfoIcon />
    </Button>
  );
}

function PreviewBody({
  entry,
  stat,
  textId,
  design,
  onPin,
}: {
  entry: PaletteView;
  stat: ColorStat | undefined;
  textId: string;
  design: Bead3dDesign;
  onPin: () => void;
}) {
  const { t, i18n } = useTranslation();
  const bead = entry.bead;
  const facts = previewFacts(entry, stat, t, i18n.language);
  const code = entry.kind === "bead" ? entry.code : null;
  // Off on every opening: this body is unmounted when the preview closes, so the state starts afresh.
  const [show3d, setShow3d] = useState(false);
  // A Custom colour has no spec. The spec is kept while it keeps its value: a parent that rebuilds `entry` or `design` with the
  // same bead in it must not hand the view a new spec, which would remount the GL canvas under the user.
  const next = bead3dSpec(entry, design);
  const kept = useRef<Bead3dSpec | null>(null);
  if (!sameBead3dSpec(kept.current, next)) kept.current = next;
  const spec = kept.current;
  // Set when the 3D chunk fails to load: the photo or colour block is back, the toggle is off, and a message says why.
  const [failed3dMessage, setFailed3dMessage] = useState(false);
  const failed3d = useCallback(() => {
    setShow3d(false);
    setFailed3dMessage(true);
  }, []);

  return (
    <>
      {bead ? (
        // A fixed box, so neither the photo arriving nor the 3D view replacing it moves the text under it.
        <div data-preview-box className="relative w-full shrink-0">
          {show3d && spec ? (
            <Bead3dView spec={spec} onFailed={failed3d} />
          ) : bead.imageKey ? (
            <ItemThumb
              imageKey={bead.imageKey}
              alt={t("designs.preview.photoAlt", { name: bead.name })}
              className="aspect-4/3 w-full shrink-0 rounded-none"
            />
          ) : (
            <div
              aria-hidden
              data-preview-swatch
              className="relative aspect-4/3 w-full shrink-0"
              style={{ backgroundColor: bead.colorHex ?? entry.hex }}
            >
              <span className="pointer-events-none absolute inset-0 ring-1 ring-swatch-edge ring-inset" />
            </div>
          )}
          {spec && (
            <Button
              type="button"
              // Filled while on: the secondary look alone was the same pressed and unpressed (issue #182).
              variant={show3d ? "default" : "secondary"}
              size="xs"
              className="absolute top-2 right-2 shadow-sm"
              aria-label={t("designs.preview.view3d")}
              aria-pressed={show3d}
              onClick={() => {
                // Pin first: the press must keep a hover preview open while the chunk loads.
                onPin();
                setFailed3dMessage(false);
                setShow3d((on) => !on);
              }}
            >
              {t("designs.preview.toggle3d")}
            </Button>
          )}
        </div>
      ) : null}
      {failed3dMessage && (
        <p role="status" className="px-3 pt-2 text-xs text-warning">
          {t("designs.preview.view3dFailed")}
        </p>
      )}
      <div id={textId} className="flex flex-col gap-3 p-3">
        <div className="flex items-start gap-3">
          {!bead && <PaletteSwatch hex={entry.hex} symbol={entry.symbol} className="size-10" />}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="font-medium break-words">{entry.label}</p>
            {code ? (
              <p className="font-mono text-xs break-all text-muted-foreground">{code}</p>
            ) : (
              !bead && <p className="text-xs text-muted-foreground">{t("designs.preview.customCaption")}</p>
            )}
          </div>
        </div>
        <PreviewStatus entry={entry} stat={stat} design={design} />
        {facts.length > 0 && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
            {facts.map((f) => (
              <div key={f.key} className="col-span-2 grid grid-cols-subgrid items-baseline">
                <dt className="text-muted-foreground">{f.label}</dt>
                <dd
                  className={cn(
                    "min-w-0 text-right break-words tabular-nums",
                    f.key === "notes" && "line-clamp-4 text-left whitespace-pre-line",
                    f.tone === "warning" && "text-warning",
                  )}
                >
                  {f.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {bead && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {/* New tab: leaving the editor from here would trade the open design for a catalog page. */}
            <a href={`/catalog/${bead.id}`} target="_blank" rel="noopener" className={LINK_CLASS}>
              <LibraryBigIcon aria-hidden className="size-3.5" />
              {t("designs.preview.openCatalog")}
            </a>
            {bead.sourceUrl && (
              // `sourceUrl` reaches here already limited to http(s) by `httpUrl` in `beadFacts` (app/lib/beading/bead-facts.ts).
              <a href={bead.sourceUrl} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
                <ExternalLinkIcon aria-hidden className="size-3.5" />
                {t("catalog.actions.openSource")}
              </a>
            )}
          </div>
        )}
      </div>
    </>
  );
}

/**
 * The states the palette row marks with one small icon (issue #240), in words: short of stock, another size than the
 * design's (with both sizes), archived, not in stock, and stock that can't be compared. Nothing when none applies.
 */
function PreviewStatus({ entry, stat, design }: { entry: PaletteView; stat: ColorStat | undefined; design: Bead3dDesign }) {
  const { t } = useTranslation();
  const status = paletteStatus(entry, stat, design.beadSize);
  const states = paletteStates(status);
  const hasBadges = states.length > 0;
  const notes = [
    status.otherSize && t("designs.palette.otherSizeHint", { size: status.otherSize, design: design.beadSize }),
    status.unknown && t("designs.stats.unknownHint"),
  ].filter((s): s is string => Boolean(s));
  if (!hasBadges && notes.length === 0) return null;
  return (
    <div data-preview-status className="flex flex-col gap-1.5">
      {hasBadges && (
        <div className="flex flex-wrap gap-1">
          {states.map((state) => (
            <Badge key={state.key} variant={state.tone === "warning" ? "warning" : "outline"} className="tabular-nums">
              {paletteStateLabel(state, t)}
            </Badge>
          ))}
        </div>
      )}
      {notes.map((note) => (
        <p key={note} className="text-xs text-muted-foreground">
          {note}
        </p>
      ))}
    </div>
  );
}

/**
 * A focus the keyboard made (`:focus-visible`), not a click on a control. `matches(":focus-visible")` throws only in a
 * browser without the selector (Safari before 15.4); probed in this repo's Playwright chromium, firefox and webkit, none
 * throws, and Tailwind v4 (`focus-visible:` classes all over `ui/`) already needs a newer browser than that.
 */
function isKeyboardFocus(target: EventTarget): boolean {
  return target instanceof Element && target.matches(":focus-visible");
}
