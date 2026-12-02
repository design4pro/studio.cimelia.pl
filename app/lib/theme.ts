import { createCookie } from "react-router";

export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];

export const themeCookie = createCookie("theme", {
  path: "/",
  sameSite: "lax",
  maxAge: 60 * 60 * 24 * 365,
});

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value);
}

/** Runs before paint so "system" never flashes the wrong theme. */
export const themeScript = `(()=>{const d=document.documentElement;if(d.dataset.theme==="system"&&matchMedia("(prefers-color-scheme: dark)").matches)d.classList.add("dark")})()`;
