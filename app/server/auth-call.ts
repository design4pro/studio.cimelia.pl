import { getAuth } from "./auth";

export type AuthCallResult<T> = { ok: true; data: T; headers: Headers } | { ok: false; status: number; code: string; message: string };

/**
 * Calls a Better Auth endpoint the way the browser client would (same cookies,
 * same origin), so plugin hooks such as the OAuth login continuation run.
 * Set-Cookie headers are returned for the caller to forward.
 */
export async function callAuth<T = unknown>(
  request: Request,
  path: string,
  init: { method?: "GET" | "POST"; body?: unknown; query?: Record<string, string> } = {},
): Promise<AuthCallResult<T>> {
  const origin = new URL(request.url).origin;
  const url = new URL(`/api/auth${path}`, origin);
  for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, v);
  const headers = new Headers({ Accept: "application/json", Origin: origin });
  const cookie = request.headers.get("Cookie");
  if (cookie) headers.set("Cookie", cookie);
  // The rate limit is per visitor IP; without it every form user would share one limit.
  const visitorIp = request.headers.get("cf-connecting-ip");
  if (visitorIp) headers.set("cf-connecting-ip", visitorIp);
  const method = init.method ?? (init.body === undefined ? "GET" : "POST");
  if (method === "POST") headers.set("Content-Type", "application/json");
  const res = await getAuth().handler(
    new Request(url, { method, headers, body: method === "POST" ? JSON.stringify(init.body ?? {}) : undefined }),
  );
  const text = await res.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      code: String(json.code ?? json.error ?? "generic"),
      message: String(json.message ?? json.error_description ?? res.statusText),
    };
  }
  const out = new Headers();
  for (const c of res.headers.getSetCookie()) out.append("Set-Cookie", c);
  return { ok: true, data: json as T, headers: out };
}

/** Where to go after an auth call: the OAuth flow's next URL, if the plugin returned one. */
export function redirectTarget(data: unknown): string | null {
  if (data && typeof data === "object" && "url" in data && typeof data.url === "string" && "redirect" in data && data.redirect) {
    return data.url;
  }
  return null;
}
