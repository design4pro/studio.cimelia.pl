import { describe, expect, it } from "vitest";
import { readSidebarCookie, sidebarCookie } from "~/lib/sidebar-state";

describe("sidebar cookie", () => {
  it("decision 1: reads the stored choice from the Cookie header, among other cookies", () => {
    expect(readSidebarCookie("sidebar_state=true")).toBe(true);
    expect(readSidebarCookie("sidebar_state=false")).toBe(false);
    expect(readSidebarCookie("theme=abc; sidebar_state=false; lng=pl")).toBe(false);
  });

  it("decision 2: no stored choice is null, so the viewport default applies", () => {
    expect(readSidebarCookie(null)).toBeNull();
    expect(readSidebarCookie("")).toBeNull();
    expect(readSidebarCookie("theme=abc")).toBeNull();
  });

  it("decision 1: near misses are not a stored choice", () => {
    expect(readSidebarCookie("old_sidebar_state=false")).toBeNull();
    expect(readSidebarCookie("sidebar_state_v2=false")).toBeNull();
    expect(readSidebarCookie("sidebar_state=falsey")).toBeNull();
    expect(readSidebarCookie("sidebar_state=")).toBeNull();
    expect(readSidebarCookie("note=sidebar_state=false")).toBeNull();
  });

  it("decision 1: writes a session cookie (no Max-Age or Expires), SameSite=Lax, for the whole site", () => {
    expect(sidebarCookie(false)).toBe("sidebar_state=false; Path=/; SameSite=Lax");
    expect(sidebarCookie(true)).toBe("sidebar_state=true; Path=/; SameSite=Lax");
  });
});
