import { type PointerEvent, useEffect, useRef } from "react";
import type { ScreenDir } from "~/lib/beading/bead-mode";
import { swipeDirection } from "~/lib/beading/swipe";

const KEY_DIR: Record<string, ScreenDir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

/** Where an arrow key belongs to something else: a dialog, a menu, a field, a radio group. */
const OWN_KEYS =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="radiogroup"], input, textarea, select, [contenteditable="true"]';

/**
 * Arrow keys and swipes step through the chart (ticket #30). Both give a direction on screen; the reducer's `move`
 * maps it through the view's rotate and flip. A swipe is the direction the content moves, like turning a page (see
 * `swipeDirection`); only touch and pen swipe, so a mouse drag does not step. Keys are left alone with a modifier held
 * and while focus is in a dialog, menu or field, where the arrows already mean something. Returns the pointer
 * handlers for the element that takes swipes (give it `touch-none`, so the browser does not start a pan).
 */
export function useBeadInput(onMove: (dir: ScreenDir) => void, enabled: boolean) {
  const move = useRef(onMove);
  move.current = onMove;

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const dir = KEY_DIR[e.key];
      if (!dir || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.target instanceof Element && e.target.closest(OWN_KEYS)) return;
      e.preventDefault();
      move.current(dir);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);

  const start = useRef<{ id: number; x: number; y: number; t: number } | null>(null);
  return {
    onPointerDown(e: PointerEvent) {
      start.current = e.pointerType === "mouse" || !e.isPrimary ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    },
    onPointerUp(e: PointerEvent) {
      const s = start.current;
      start.current = null;
      if (!enabled || !s || s.id !== e.pointerId) return;
      const dir = swipeDirection(e.clientX - s.x, e.clientY - s.y, e.timeStamp - s.t);
      if (dir) move.current(dir);
    },
    onPointerCancel() {
      start.current = null;
    },
  };
}
