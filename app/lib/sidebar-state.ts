/**
 * The user's choice of an open or collapsed sidebar, kept in a session cookie so the server renders it right away.
 * Only a toggle writes it; a default taken from the viewport never does.
 * Not react-router's `createCookie`: that encodes the value, and this one is written in plain text from
 * `document.cookie`.
 */
// Not `sidebar_state`: older code wrote that name for 7 days, and a leftover is not a choice made under these rules.
const NAME = "sidebar_open";

/** `null` when the Cookie header holds no choice. */
export function readSidebarCookie(cookieHeader: string | null): boolean | null {
  const value = new RegExp(`(?:^|;\\s*)${NAME}=(true|false)(?:;|$)`).exec(cookieHeader ?? "")?.[1];
  return value === undefined ? null : value === "true";
}

/** For `document.cookie`. No Max-Age or Expires: the cookie ends with the browser session. */
export function sidebarCookie(open: boolean): string {
  return `${NAME}=${open}; Path=/; SameSite=Lax`;
}
