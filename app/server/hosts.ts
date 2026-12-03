import { env } from "cloudflare:workers";

/**
 * Every fact about the app's hosts (plan docs/plans/studio-domain-switch.md §3.2). Set only in
 * wrangler.jsonc `vars`: BETTER_AUTH_URL (main origin), AUTH_EXTRA_ORIGINS and REDIRECT_HOSTS.
 */
export interface HostConfig {
  /** Main origin, e.g. "https://studio.cimelia.pl". No trailing slash. From BETTER_AUTH_URL. */
  readonly canonicalOrigin: string;
  /** Extra origins Better Auth trusts, besides canonicalOrigin. Exact https origins only. */
  readonly extraTrustedOrigins: readonly string[];
  /** Hostnames answered with a 308 to canonicalOrigin. Lower case, exact match. */
  readonly redirectHosts: readonly string[];
}

export class HostConfigError extends Error {
  override name = "HostConfigError";
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const HOSTNAME = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;

function list(value: string | undefined) {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Parses an origin-only URL. Refuses wildcards, credentials, a path other than "/", a query or a hash. */
function parseOrigin(name: string, raw: string) {
  const fail = (why: string) => new HostConfigError(`${name}: ${why} (${JSON.stringify(raw)})`);
  if (raw.includes("*")) throw fail("wildcards are not allowed");
  if (/[?#]/.test(raw)) throw fail("must not have a query or hash");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw fail("not a URL");
  }
  if (url.username || url.password) throw fail("must not have credentials");
  if (url.pathname !== "/") throw fail("must not have a path");
  return url;
}

/** Pure. Throws HostConfigError on any bad value (fail closed, never a silent fallback). */
export function parseHostConfig(vars: {
  BETTER_AUTH_URL: string;
  AUTH_EXTRA_ORIGINS?: string;
  REDIRECT_HOSTS?: string;
}): HostConfig {
  const canonical = parseOrigin("BETTER_AUTH_URL", vars.BETTER_AUTH_URL.trim());
  if (!(canonical.protocol === "https:" || (canonical.protocol === "http:" && LOOPBACK.has(canonical.hostname)))) {
    throw new HostConfigError(`BETTER_AUTH_URL: must be https (http only on a loopback host)`);
  }
  const canonicalOrigin = canonical.origin;

  const extraTrustedOrigins: string[] = [];
  for (const entry of list(vars.AUTH_EXTRA_ORIGINS)) {
    const url = parseOrigin("AUTH_EXTRA_ORIGINS", entry);
    if (url.protocol !== "https:") throw new HostConfigError(`AUTH_EXTRA_ORIGINS: must be https (${JSON.stringify(entry)})`);
    if (entry !== url.origin) throw new HostConfigError(`AUTH_EXTRA_ORIGINS: must be an exact origin (${JSON.stringify(entry)})`);
    if (entry !== canonicalOrigin && !extraTrustedOrigins.includes(entry)) extraTrustedOrigins.push(entry);
  }

  const redirectHosts: string[] = [];
  for (const entry of list(vars.REDIRECT_HOSTS)) {
    const host = entry.toLowerCase();
    if (!HOSTNAME.test(host)) throw new HostConfigError(`REDIRECT_HOSTS: must be a bare hostname (${JSON.stringify(entry)})`);
    if (host === canonical.hostname) throw new HostConfigError(`REDIRECT_HOSTS: ${host} is the canonical host (redirect loop)`);
    if (!redirectHosts.includes(host)) redirectHosts.push(host);
  }

  return { canonicalOrigin, extraTrustedOrigins, redirectHosts };
}

let cached: HostConfig | undefined;

/** parseHostConfig(env), cached per isolate like getAuth(). */
export function getHostConfig(): HostConfig {
  cached ??= parseHostConfig(env);
  return cached;
}

/** Pure. A 308 Response when the request's host is in redirectHosts, else null. */
export function hostRedirect(request: Request, config: HostConfig): Response | null {
  const url = new URL(request.url);
  // workerd lower-cases the host but keeps a trailing dot (probe U14); strip exactly one.
  const host = url.hostname.endsWith(".") ? url.hostname.slice(0, -1) : url.hostname;
  // Second guard against a loop: the canonical host is never redirected, whatever the list says.
  if (host === new URL(config.canonicalOrigin).hostname) return null;
  if (!config.redirectHosts.includes(host)) return null;
  // Joined as strings, never new URL(path, base): a "//evil.example" pathname would change the host.
  return new Response(null, {
    status: 308,
    headers: { Location: config.canonicalOrigin + url.pathname + url.search, "Cache-Control": "max-age=86400" },
  });
}
