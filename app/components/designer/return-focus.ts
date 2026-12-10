import type { RefObject } from "react";

/**
 * `onCloseAutoFocus` for a dialog with no `DialogTrigger`: focus goes back to the control that opened it. With no such
 * control on the page any more, Radix does what it does by default.
 */
export const returnFocusTo = (opener: RefObject<HTMLElement | null> | undefined) => (event: Event) => {
  const el = opener?.current;
  if (!el?.isConnected) return;
  event.preventDefault();
  el.focus();
};
