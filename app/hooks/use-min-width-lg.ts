import { useSyncExternalStore } from "react";

const LG = "(min-width: 64rem)";

/** Whether the `lg` layout (side column) is in use; null on the server and during hydration. */
export function useMinWidthLg(): boolean | null {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(LG);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(LG).matches,
    () => null,
  );
}
