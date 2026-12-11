/**
 * Signup closed (ticket #228, decision 1), through the real Worker (workers/app.ts). vitest.config.ts opens signup for
 * every other test file; this one removes the setting before the first request, so the Worker runs as deployed.
 *
 * LOCAL ONLY: Requests are built in JS, so each POST sets Content-Length itself (workerd adds none).
 */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildAuthOptions } from "~/server/auth-options";
import { createDb } from "~/server/db/client";
import * as schema from "~/server/db/schema";

vi.mock("virtual:react-router/server-build", async () => (await import("./auth-server-build")).authServerBuild());

const { default: worker } = await import("../workers/app");

const ORIGIN = "http://localhost:5173";

beforeAll(() => {
  delete (env as { SIGNUP_OPEN?: string }).SIGNUP_OPEN;
});

async function callWorker(request: Request) {
  const ctx = createExecutionContext();
  const res = await worker.fetch!(request as never, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

function post(path: string, body: string, contentType: string, headers: Record<string, string> = {}) {
  return callWorker(
    new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: {
        origin: ORIGIN,
        "content-type": contentType,
        "content-length": String(new TextEncoder().encode(body).byteLength),
        ...headers,
      },
      body,
    }),
  );
}

const postJson = (path: string, body: unknown) => post(path, JSON.stringify(body), "application/json");
const postForm = (path: string, fields: Record<string, string>) =>
  post(path, new URLSearchParams(fields).toString(), "application/x-www-form-urlencoded");

const newAccount = () => ({
  name: "Stranger",
  email: `closed+${crypto.randomUUID()}@example.test`,
  password: `pw-${crypto.randomUUID()}`,
});

/** An account made while signup was open: the app's own options on the same database, with signup opened. */
async function existingAccount() {
  const open = betterAuth(
    buildAuthOptions({
      database: drizzleAdapter(createDb(env.DB), { provider: "sqlite", schema }),
      baseURL: ORIGIN,
      secret: env.BETTER_AUTH_SECRET,
      signupOpen: true,
    }),
  );
  const account = newAccount();
  await open.api.signUpEmail({ body: account });
  return account;
}

const userCount = async () => (await createDb(env.DB).select({ id: schema.user.id }).from(schema.user)).length;

describe("signup closed", () => {
  it("decision 1: a direct POST to the email signup endpoint is refused and no user row is created", async () => {
    const before = await userCount();

    const res = await postJson("/api/auth/sign-up/email", newAccount());

    expect(res.status).toBe(400);
    expect(((await res.json()) as { code?: string }).code).toBe("EMAIL_PASSWORD_SIGN_UP_DISABLED");
    expect(res.headers.getSetCookie()).toEqual([]);
    expect(await userCount()).toBe(before);
  });

  it.each([
    ["en", "New accounts cannot be created right now."],
    ["pl", "Na razie nie można zakładać nowych kont."],
  ])("decision 1: the signup page tells a visitor signup is closed and offers no form (%s)", async (lang, message) => {
    const res = await callWorker(new Request(`${ORIGIN}/signup`, { headers: { accept: "text/html", "accept-language": lang } }));
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(html).toContain(message);
    expect(html).not.toContain('name="password"');
    expect(html).toContain('href="/login"');
  });

  const loginPage = async (query = "") =>
    (await callWorker(new Request(`${ORIGIN}/login${query}`, { headers: { accept: "text/html", "accept-language": "en" } }))).text();

  it("decision 1: the sign-in page offers no link to create an account", async () => {
    const html = await loginPage("?next=%2Fdesigns");

    expect(html).toContain('name="password"');
    expect(html).not.toContain('href="/signup');
    expect(html).not.toContain("Create account");
  });

  it("near miss: with signup open the sign-in page links to it, keeping where the visitor was going", async () => {
    const vars = env as { SIGNUP_OPEN?: string };
    vars.SIGNUP_OPEN = "true";
    try {
      expect(await loginPage("?next=%2Fdesigns")).toContain('href="/signup?next=%2Fdesigns"');
    } finally {
      delete vars.SIGNUP_OPEN;
    }
  });

  it("decision 1: a POST of the signup form is refused and no user row is created", async () => {
    const before = await userCount();

    const res = await postForm("/signup", newAccount());

    expect(res.status).toBe(400);
    expect(res.headers.getSetCookie().filter((c) => c.includes("session_token"))).toEqual([]);
    expect(await userCount()).toBe(before);
  });

  it("decision 1: social sign-in, the other route that could create a user, has no provider", async () => {
    const before = await userCount();

    const res = await postJson("/api/auth/sign-in/social", { provider: "google", idToken: { token: "made-up" } });

    expect(res.status).toBe(404);
    expect(((await res.json()) as { code?: string }).code).toBe("PROVIDER_NOT_FOUND");
    expect(await userCount()).toBe(before);
  });

  it("decision 1: an existing account signs in at the endpoint", async () => {
    const account = await existingAccount();

    const res = await postJson("/api/auth/sign-in/email", { email: account.email, password: account.password });

    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie().some((c) => c.includes("session_token="))).toBe(true);
  });

  it("decision 1: an existing account signs in through the form", async () => {
    const account = await existingAccount();

    const res = await postForm("/login", { email: account.email, password: account.password });

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/");
    expect(res.headers.getSetCookie().some((c) => c.includes("session_token="))).toBe(true);
  });
}, 30_000);
