/**
 * The shipped wrangler.jsonc (plan docs/plans/studio-domain-switch.md §3.5). The other tests run with the
 * test hosts from vitest.config.ts, so this is the one check that the real `vars` parse: a bad value would
 * make every request fail in production (fail closed). Read with Vite `?raw`; workerd has no file access.
 */
import { describe, expect, it } from "vitest";
import raw from "../wrangler.jsonc?raw";
import { parseHostConfig } from "~/server/hosts";

/** Removes // and /* *\/ comments outside strings ("https://…" keeps its slashes). */
function stripJsonComments(text: string) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2) + 1;
      if (i === 0) throw new Error("unclosed comment");
    } else {
      out += c;
    }
  }
  return out;
}

const config = JSON.parse(stripJsonComments(raw)) as {
  vars: { BETTER_AUTH_URL: string; AUTH_EXTRA_ORIGINS?: string; REDIRECT_HOSTS?: string };
  preview_urls?: boolean;
  routes: { pattern: string; custom_domain?: boolean }[];
};

describe("wrangler.jsonc as shipped", () => {
  it("its host vars pass parseHostConfig, with an https main origin", () => {
    const hosts = parseHostConfig(config.vars);
    expect(hosts.canonicalOrigin).toMatch(/^https:\/\//);
  });

  it("the main host is one of the Worker's custom domains", () => {
    const host = new URL(config.vars.BETTER_AUTH_URL).hostname;
    expect(config.routes.filter((r) => r.custom_domain).map((r) => r.pattern)).toContain(host);
  });

  it("preview URLs are off (they would serve the app on a host outside the host config)", () => {
    expect(config.preview_urls).toBe(false);
  });
});
