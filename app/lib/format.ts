import type { Unit } from "./domain";

const intlLocale = (locale: string) => (locale === "pl" ? "pl-PL" : "en-GB");

export function formatNumber(value: number | null | undefined, locale: string, maxFractionDigits = 2) {
  if (value == null) return "";
  return new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: maxFractionDigits }).format(value);
}

/**
 * Options for a plural string that shows its count: `count` picks the plural form, `number` is the same
 * count in the locale's format ("30 000" in pl). The string shows `{{number}}`, never `{{count}}`.
 */
export function countParams(count: number, locale: string) {
  return { count, number: formatNumber(count, locale, 0) };
}

export function formatQuantity(value: number, unit: Unit, unitLabel: string, locale: string) {
  return `${formatNumber(value, locale)} ${unit === "g" || unit === "m" ? unit : unitLabel}`;
}

export function formatPrice(value: number | null | undefined, currency: string | null | undefined, locale: string) {
  if (value == null) return "";
  return new Intl.NumberFormat(intlLocale(locale), { style: "currency", currency: currency ?? "PLN" }).format(value);
}

/** `timeZone` defaults to the runtime's own zone. In components use `useFormatDate`, which avoids a hydration mismatch. */
export function formatDate(value: Date | string | number, locale: string, withTime = true, timeZone?: string) {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(value));
}

/** Converts a submitted form into a plain object; "__none" from selects means "not set". */
export function formObject(form: FormData) {
  const out: Record<string, string> = {};
  for (const [k, v] of form.entries()) {
    if (typeof v === "string") out[k] = v === "__none" ? "" : v;
  }
  return out;
}
