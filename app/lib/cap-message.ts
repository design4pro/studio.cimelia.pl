// The words for a refusal by a per-user cap (issue #229), for every page that shows one.
import type { TFunction } from "i18next";
import { formatNumber } from "./format";
import { capOf, USER_CAPS, type UserCap } from "./user-caps";

/** `{{max}}` of the `caps.*` strings, in the locale's format. */
export function capParams(cap: UserCap, locale: string) {
  return { max: formatNumber(USER_CAPS[cap], locale, 0) };
}

export function capText(t: TFunction, locale: string, cap: UserCap) {
  return t(`caps.${cap}`, capParams(cap, locale));
}

/** The message for an action's answer that a cap refused, or null for any other answer. */
export function capMessage(t: TFunction, locale: string, answer: unknown): string | null {
  const cap = capOf(answer);
  return cap && capText(t, locale, cap);
}
