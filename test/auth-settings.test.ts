/** The auth settings read from the Worker's vars (ticket #228), and what the committed config sets. */
import { describe, expect, it } from "vitest";
import { parseAuthSettings } from "~/server/auth-settings";
import raw from "../wrangler.jsonc?raw";

describe("SIGNUP_OPEN", () => {
  it('decision 1: "true" opens signup', () => {
    expect(parseAuthSettings({ SIGNUP_OPEN: "true" }).signupOpen).toBe(true);
  });

  it.each([undefined, "", "false", "TRUE", "True", " true", "true ", "1", "yes", "truee"])(
    "decision 1: %j leaves signup closed",
    (value) => {
      expect(parseAuthSettings({ SIGNUP_OPEN: value }).signupOpen).toBe(false);
    },
  );
});

describe("AUTH_RATE_LIMIT", () => {
  it('decision 2: "off" switches the rate limit off', () => {
    expect(parseAuthSettings({ AUTH_RATE_LIMIT: "off" }).rateLimit).toBe(false);
  });

  it.each([undefined, "", "on", "OFF", "Off", " off", "off ", "false", "0", "offf"])("decision 2: %j leaves the rate limit on", (value) => {
    expect(parseAuthSettings({ AUTH_RATE_LIMIT: value }).rateLimit).toBe(true);
  });
});

describe("wrangler.jsonc, the config that deploys", () => {
  // The names appear nowhere, comments aside: not at the top level, not in env.production or env.staging.
  const settings = raw.split("\n").filter((line) => !line.trim().startsWith("//"));

  it("decision 1: no environment opens signup", () => {
    expect(settings.filter((line) => line.includes("SIGNUP_OPEN"))).toEqual([]);
  });

  it("decision 2: no environment switches the rate limit off", () => {
    expect(settings.filter((line) => line.includes("AUTH_RATE_LIMIT"))).toEqual([]);
  });
});
