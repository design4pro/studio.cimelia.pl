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
import { Button } from "~/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "~/components/ui/popover";
import { cn } from "~/lib/utils";
import { previewFacts } from "./bead-preview-facts";
import { PaletteSwatch } from "./palette-swatch";
import type { ColorStat, PaletteView } from "./types";

/** How long the pointer rests on a row before its preview opens: shorter feels twitchy while moving down the list. */
export const PREVIEW_OPEN_DELAY_MS = 400;
/** The grace to cross from the row to the preview without it closing. */
export const PREVIEW_CLOSE_DELAY_MS = 150;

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
  className,
  children,
}: {
  entry: PaletteView;
  stat: ColorStat | undefined;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpenState] = useState(false);
  const via = useRef<Via | null>(null);
  const closedVia = useRef<Via | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const infoRef = useRef<HTMLButtonElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const contentId = useId();

  const cancel = useCallback(() => clearTimeout(timer.current), []);
  useEffect(() => cancel, [cancel]);

  const setOpen = useCallback((next: boolean, how: Via | null = null) => {
    if (!next) {
      closedVia.current = via.current;
      via.current = null;
    } else if (via.current == null) {
      via.current = how;
    }
    setOpenState(next);
  }, []);

  const later = (next: boolean, delay: number) => {
    cancel();
    timer.current = setTimeout(() => setOpen(next, "hover"), delay);
  };
  /** Hover and focus opened it; a pinned one (from the info button) stays until it is dismissed. */
  const pinned = () => via.current === "button";

  const toggle = () => {
    cancel();
    if (open && via.current === "button") {
      setOpen(false);
    } else if (open) {
      // Opened by hover: the click pins it, and the focus goes in, as for a preview opened from the button.
      via.current = "button";
      contentRef.current?.focus();
    } else {
      setOpen(true, "button");
    }
  };

  const onPointerEnter = (e: PointerEvent) => {
    // Touch has no hover; a held button means a drag is going on, over rows it passes.
    if (e.pointerType === "touch" || e.buttons !== 0 || pinned()) return;
    later(true, PREVIEW_OPEN_DELAY_MS);
  };
  const onPointerLeave = (e: PointerEvent) => {
    if (e.pointerType === "touch" || pinned()) return;
    later(false, PREVIEW_CLOSE_DELAY_MS);
  };
  const onPointerDown = (e: PointerEvent) => {
    if (pinned() || (e.target as Element).closest("[data-preview-trigger]")) return;
    cancel();
    if (open) setOpen(false);
  };
  const onFocus = (e: FocusEvent) => {
    if (pinned() || !isKeyboardFocus(e.target)) return;
    later(true, PREVIEW_OPEN_DELAY_MS);
  };
  const onBlur = (e: FocusEvent<HTMLLIElement>) => {
    if (pinned() || e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    later(false, PREVIEW_CLOSE_DELAY_MS);
  };

  const side = usePreviewSide();

  return (
    <Preview.Provider value={{ open, contentId, infoRef, toggle, name: entry.label }}>
      <Popover open={open} onOpenChange={(next) => setOpen(next)}>
        <PopoverAnchor asChild>
          <li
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
            if (e.pointerType !== "touch" && !pinned()) later(false, PREVIEW_CLOSE_DELAY_MS);
          }}
          // Hover and focus opened it without taking the focus; the info button moves it in and back.
          onOpenAutoFocus={(e) => {
            if (via.current !== "button") e.preventDefault();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (closedVia.current === "button") infoRef.current?.focus();
            closedVia.current = null;
          }}
          // The info button is the trigger: its own press must not count as "outside" and close it before the click toggles it.
          onPointerDownOutside={(e) => {
            if (infoRef.current?.contains(e.target as Node)) e.preventDefault();
          }}
          onFocusOutside={(e) => {
            // A hover preview stays while the focus is in the row it belongs to.
            if (via.current !== "button" && e.target instanceof Node && infoRef.current?.closest("li")?.contains(e.target))
              e.preventDefault();
          }}
        >
          <PreviewBody entry={entry} stat={stat} />
        </PopoverContent>
      </Popover>
    </Preview.Provider>
  );
}

/** The row's info button: opens the preview and keeps it open, for touch and for a screen reader. */
export function BeadPreviewButton({ className }: { className?: string }) {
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
      className={cn(
        "shrink-0 text-muted-foreground opacity-70 group-hover/row:opacity-100 hover:text-foreground aria-expanded:opacity-100",
        className,
      )}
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

function PreviewBody({ entry, stat }: { entry: PaletteView; stat: ColorStat | undefined }) {
  const { t, i18n } = useTranslation();
  const bead = entry.bead;
  const facts = previewFacts(entry, stat, t, i18n.language);
  const code = entry.kind === "bead" ? entry.code : null;

  return (
    <>
      {bead ? (
        // A fixed box, so the photo arriving never moves the text under it.
        bead.imageKey ? (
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
        )
      ) : null}
      <div className="flex flex-col gap-3 p-3">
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
            <a
              href={`/catalog/${bead.id}`}
              target="_blank"
              rel="noopener"
              className="inline-flex items-center gap-1 underline-offset-4 hover:underline focus-visible:underline"
            >
              <LibraryBigIcon aria-hidden className="size-3.5" />
              {t("designs.preview.openCatalog")}
            </a>
            {bead.sourceUrl && (
              <a
                href={bead.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline-offset-4 hover:underline focus-visible:underline"
              >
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

/** A focus the keyboard made (`:focus-visible`), not a click on a control. */
function isKeyboardFocus(target: EventTarget): boolean {
  try {
    return target instanceof Element && target.matches(":focus-visible");
  } catch {
    return false;
  }
}

const LG = "(min-width: 64rem)";

/** To the left of the side column on `lg` (never over the rows), above the row in the bottom sheet below it. */
function usePreviewSide(): "left" | "top" {
  const wide = useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(LG);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(LG).matches,
    () => true,
  );
  return wide ? "left" : "top";
}
