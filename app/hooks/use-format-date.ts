import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { formatDate } from "~/lib/format";

const subscribe = () => () => {};

/**
 * Formats dates in the browser's time zone without a hydration mismatch. The server (UTC in the Worker)
 * and the hydrating client both render UTC; right after hydration React re-renders with the local zone.
 */
export function useFormatDate() {
  const { i18n } = useTranslation();
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return (value: Date | string | number, withTime = true) => formatDate(value, i18n.language, withTime, hydrated ? undefined : "UTC");
}
