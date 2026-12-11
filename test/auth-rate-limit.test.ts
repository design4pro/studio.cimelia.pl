/**
 * Rate limit on sign-in and signup (ticket #228, decision 2), through the real Worker (workers/app.ts). vitest.config.ts
 * switches the limiter off for every other test file; this one removes the switch before the first request, so the
 * Worker runs as deployed. Signup is opened so that signup requests reach the account code.
 *
 * LOCAL ONLY: Requests are built in JS, so each POST sets Content-Length itself (workerd adds none), and each sets
 * cf-connecting-ip itself, which Cloudflare adds on a real request. That the deployed Worker receives it needs a
 * check after deploy.
 */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "~/server/db/client";
import * as schema from "~/server/db/schema";

vi.mock("virtual:react-router/server-build", async () => (await import("./auth-server-build")).authServerBuild());

const { default: worker } = await import("../workers/app");

const ORIGIN = "http://localhost:5173";

beforeAll(() => {
  const vars = env as { SIGNUP_OPEN?: string; AUTH_RATE_LIMIT?: string };
  vars.SIGNUP_OPEN = "true";
  delete vars.AUTH_RATE_LIMIT;
});

async function callWorker(request: Request) {
  const ctx = createExecutionContext();
  const res = await worker.fetch!(request as never, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

function post(path: string, body: string, contentType: string, headers: Record<string, string>) {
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

/** A visitor IP no other test uses (documentation range 2001:db8::/32, a new /64 each time). */
let visitors = 0;
const newIp = () => `2001:db8:0:${(++visitors).toString(16)}::1`;

/** A wrong sign-in: 401 while the limiter lets it through. */
const signIn = (ip: string, path = "/api/auth/sign-in/email", headers: Record<string, string> = {}) =>
  post(path, JSON.stringify({ email: "nobody@example.test", password: "not-the-password" }), "application/json", {
    "cf-connecting-ip": ip,
    ...headers,
  });

const rows = async (table: typeof schema.user | typeof schema.rateLimit) =>
  (await createDb(env.DB).select({ id: table.id }).from(table)).length;

async function statuses(times: number, send: () => Promise<Response>) {
  const out: number[] = [];
  for (let i = 0; i < times; i++) out.push((await send()).status);
  return out;
}

describe("rate limit on sign-in and signup", () => {
  it("decision 2: the 4th sign-in from one IP within 10 s is refused, and another IP has its own limit", async () => {
    const ip = newIp();

    expect(await statuses(4, () => signIn(ip))).toEqual([401, 401, 401, 429]);
    expect((await signIn(newIp())).status).toBe(401);
  });

  it("decision 2: the sign-in form passes the visitor's IP on, so each visitor has their own limit", async () => {
    const ip = newIp();
    const formSignIn = (visitor: string) =>
      post("/login", "email=nobody%40example.test&password=not-the-password", "application/x-www-form-urlencoded", {
        "cf-connecting-ip": visitor,
      });

    expect(await statuses(3, () => formSignIn(ip))).toEqual([400, 400, 400]);
    const refused = await formSignIn(ip);
    const other = await formSignIn(newIp());

    expect(refused.status).toBe(429);
    expect(await refused.text()).toContain("Too many attempts. Wait a few seconds and try again.");
    expect(other.status).toBe(400);
    expect(await other.text()).toContain("Wrong email or password.");
  });

  it("decision 2: the 4th signup from one IP is refused and creates no account; another IP can still sign up", async () => {
    const ip = newIp();
    const signUp = (visitor: string) =>
      post(
        "/api/auth/sign-up/email",
        JSON.stringify({ name: "Visitor", email: `limit+${crypto.randomUUID()}@example.test`, password: "long-enough-password" }),
        "application/json",
        { "cf-connecting-ip": visitor },
      );
    const before = await rows(schema.user);

    expect(await statuses(4, () => signUp(ip))).toEqual([200, 200, 200, 429]);
    expect(await rows(schema.user)).toBe(before + 3);
    expect((await signUp(newIp())).status).toBe(200);
  });

  it("decision 2: the count is kept in D1", async () => {
    const before = await rows(schema.rateLimit);

    await signIn(newIp());

    expect(await rows(schema.rateLimit)).toBe(before + 1);
  });

  it("decision 2: a different X-Forwarded-For does not give the same visitor a new limit", async () => {
    const ip = newIp();
    let forged = 0;

    expect(await statuses(4, () => signIn(ip, undefined, { "x-forwarded-for": `198.51.100.${++forged}` }))).toEqual([401, 401, 401, 429]);
  });

  it("decision 2: IPv6 addresses in one /64 share a limit; the neighbouring /64 has its own", async () => {
    await statuses(3, () => signIn("2001:db8:64:a::1"));

    expect((await signIn("2001:db8:64:a:ffff:ffff:ffff:ffff")).status).toBe(429);
    expect((await signIn("2001:db8:64:b::1")).status).toBe(401);
  });

  it("decision 2: a trailing slash does not give the same visitor a new limit", async () => {
    const ip = newIp();
    await statuses(3, () => signIn(ip));

    expect((await signIn(ip, "/api/auth/sign-in/email/")).status).toBe(429);
  });

  // The rules match exact paths, so a spelling the router accepted but no rule matched would be a way round them.
  it.each([
    "/api/auth//sign-in/email",
    "/api/auth/sign-in//email",
    "/api/auth/sign-in/%65mail",
    "/api/auth/sign-in/EMAIL",
    "/api//auth/sign-in/email",
  ])("decision 2: %s does not reach sign-in past the limit", async (path) => {
    const ip = newIp();
    await statuses(3, () => signIn(ip));

    expect([404, 429]).toContain((await signIn(ip, path)).status);
  });

  it("decision 2: the 6th OAuth client registration from one IP within a minute is refused; another IP can still register", async () => {
    const ip = newIp();
    const register = (visitor: string) =>
      post(
        "/api/auth/oauth2/register",
        JSON.stringify({
          client_name: "Rate limit probe",
          application_type: "native",
          redirect_uris: ["http://127.0.0.1:33418/callback"],
          token_endpoint_auth_method: "none",
        }),
        "application/json",
        { "cf-connecting-ip": visitor },
      );

    const answers = await statuses(6, () => register(ip));

    expect(answers.slice(0, 5).every((status) => status < 300)).toBe(true);
    expect(answers[5]).toBe(429);
    expect((await register(newIp())).status).toBeLessThan(300);
  });

  it.each([
    ["/api/auth/change-password", { currentPassword: "not-the-password", newPassword: "long-enough-password" }],
    ["/api/auth/change-email", { newEmail: "someone@example.test" }],
  ])("decision 2: the 4th POST to %s from one IP within 10 s is refused", async (path, body) => {
    const ip = newIp();

    const answers = await statuses(4, () => post(path, JSON.stringify(body), "application/json", { "cf-connecting-ip": ip }));

    expect(answers.slice(0, 3)).not.toContain(429);
    expect(answers[3]).toBe(429);
  });

  // Each count is one past the limit the library's OAuth plugin would apply by itself: 20 token requests and 30
  // authorize requests a minute.
  it.each([
    [
      "/oauth2/token",
      21,
      (ip: string) =>
        post(
          "/api/auth/oauth2/token",
          "grant_type=refresh_token&refresh_token=made-up&client_id=made-up",
          "application/x-www-form-urlencoded",
          {
            "cf-connecting-ip": ip,
          },
        ),
    ],
    [
      "/oauth2/authorize",
      31,
      (ip: string) =>
        callWorker(
          new Request(`${ORIGIN}/api/auth/oauth2/authorize?client_id=made-up&response_type=code`, { headers: { "cf-connecting-ip": ip } }),
        ),
    ],
  ])("near miss: %s, which MCP clients call, is not limited", async (_, times, send) => {
    const ip = newIp();
    const before = await rows(schema.rateLimit);

    const answers = await statuses(times, () => send(ip));

    expect(answers).not.toContain(429);
    expect(await rows(schema.rateLimit)).toBe(before);
  });
}, 30_000);
