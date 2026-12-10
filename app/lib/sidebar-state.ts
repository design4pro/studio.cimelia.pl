/**
 * The user's choice of an open or collapsed sidebar, kept in a session cookie so the server renders it right away.
 * Only a toggle writes it; a default taken from the viewport never does.
 */
const NAME = "sidebar_state";

/** `null` when the Cookie header holds no choice. */
export function readSidebarCookie(cookieHeader: string | null): boolean | null {
  const value = new RegExp(`(?:^|;\\s*)${NAME}=(true|false)(?:;|$)`).exec(cookieHeader ?? "")?.[1];
  return value === undefined ? null : value === "true";
}

/** For `document.cookie`. No Max-Age or Expires: the cookie ends with the browser session. */
export function sidebarCookie(open: boolean): string {
  return `${NAME}=${open}; Path=/; SameSite=Lax`;
}
