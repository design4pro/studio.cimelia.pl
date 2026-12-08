import type { Unit } from "./domain";
import { MAX_STOCK_AMOUNT } from "./schemas";

const intlLocale = (locale: string) => (locale === "pl" ? "pl-PL" : "en-GB");

// Building an Intl formatter is costly (~2.5 ms at 4x CPU); reuse one per locale and options.
const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();

export function numberFormat(locale: string, options: Intl.NumberFormatOptions) {
  const key = `${locale}|${JSON.stringify(options)}`;
  let f = numberFormats.get(key);
  if (!f) numberFormats.set(key, (f = new Intl.NumberFormat(locale, options)));
  return f;
}

function dateFormat(locale: string, options: Intl.DateTimeFormatOptions) {
  const key = `${locale}|${JSON.stringify(options)}`;
  let f = dateFormats.get(key);
  if (!f) dateFormats.set(key, (f = new Intl.DateTimeFormat(locale, options)));
  return f;
}

export function formatNumber(value: number | null | undefined, locale: string, maxFractionDigits = 2) {
  if (value == null) return "";
  return numberFormat(intlLocale(locale), { maximumFractionDigits: maxFractionDigits }).format(value);
}

/** "ΔE 1.4": a CIEDE2000 difference cut to one decimal, not rounded, so 0.96 never reads as 1.0 in the band under 1. */
export function formatDeltaE(value: number, locale: string) {
  const options = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
  return `ΔE ${numberFormat(intlLocale(locale), options).format(Math.floor(value * 10) / 10)}`;
}

/**
 * Options for a plural string that shows its count: `count` picks the plural form, `number` is the same
 * count in the locale's format ("30 000" in pl). The string shows `{{number}}`, never `{{count}}`.
 */
export function countParams(count: number, locale: string) {
  return { count, number: formatNumber(count, locale, 0) };
}

/** `{{max}}` of the strings about the stock limit: the most an Item holds, in the locale's format. */
export function stockLimitParams(locale: string) {
  return { max: formatNumber(MAX_STOCK_AMOUNT, locale, 0) };
}

export function formatQuantity(value: number, unit: Unit, unitLabel: string, locale: string) {
  return `${formatNumber(value, locale)} ${unit === "g" || unit === "m" ? unit : unitLabel}`;
}

export function formatPrice(value: number | null | undefined, currency: string | null | undefined, locale: string) {
  if (value == null) return "";
  return numberFormat(intlLocale(locale), { style: "currency", currency: currency ?? "PLN" }).format(value);
}

/** `timeZone` defaults to the runtime's own zone. In components use `useFormatDate`, which avoids a hydration mismatch. */
export function formatDate(value: Date | string | number, locale: string, withTime = true, timeZone?: string) {
  return dateFormat(intlLocale(locale), {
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
