// LOCAL SMOKE ONLY (plan docs/plans/studio-staging.md §3.4 "Missing APP_ENV throws", §6.3 rows L1 to L9).
// A stand-in for Cloudflare Access on loopback: a certs document (JWKS) and a token minter. Never deployed, never
// pointed at a real team. e2e/staging/dev.sh starts it; e2e/staging/wrangler.jsonc names it as the team domain
// `127.0.0.1:<port>`.
//
// Plain http, on purpose. app/server/access-jwt.ts `teamOrigin()` uses `http://` only for a `127.0.0.1:<port>` team
// domain (workerd cannot trust a local TLS certificate), so the minted `iss` is `http://127.0.0.1:<port>` and the
// Worker fetches `http://127.0.0.1:<port>/cdn-cgi/access/certs`. parseAppEnv accepts that form only on loopback, and
// T1 plus the deploy identity check forbid it in the real wrangler.jsonc.
//
// The signing keys are made at start-up and live only in this process, so a token dies with the stub.
//
// Endpoints (GET only, 127.0.0.1 only):
//   /cdn-cgi/access/certs  { keys: [the signing JWK], public_cert, public_certs } shaped like Access's answer.
//                          public_cert / public_certs hold ONLY the "public-cert-only" key (A23: the Worker must not
//                          use them). Each call adds 1 to certsFetches.
//   /mint                  a token (text/plain) shaped like an Access application token, valid for 1 h.
//                          Query switches, each one breaks exactly one thing (A23):
//                            expired=1         exp 1 h in the past (beyond the Worker's 60 s leeway)
//                            future=1          nbf 1 h in the future
//                            kid=<s>           header kid <s>, still signed with the real key (unknown kid);
//                                              kid=public-cert-only signs with the key found only in public_cert
//                            aud=<s>           aud ["<s>"] instead of the configured AUD tag
//                            audString=1       aud as a plain string (valid: the Worker accepts both forms)
//                            iss=<s>           iss <s> (for example https://127.0.0.1:<port>, the wrong scheme)
//                            alg=none|HS256    header alg; `none` has an empty signature, HS256 an HMAC
//                            badsig=1          last signature byte flipped
//   /stats                 { certsFetches, mints, port, iss, aud } for the cache rows (L9e)
//   anything else          404
//
// Usage: STUB_PORT=5185 ACCESS_AUD=e2e-staging-aud-0000 node e2e/staging/access-stub.mjs
// Logs one line per request (method, path, status); never a token.
import crypto from "node:crypto";
import http from "node:http";

const PORT = Number(process.env.STUB_PORT ?? "5185");
const AUD = process.env.ACCESS_AUD ?? "e2e-staging-aud-0000";
if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535) throw new Error(`access-stub: bad STUB_PORT ${process.env.STUB_PORT}`);
if (!/^\S+$/.test(AUD)) throw new Error("access-stub: ACCESS_AUD must be a non-empty word");

const ISS = `http://127.0.0.1:${PORT}`;
const KID = `e2e-stub-${crypto.randomBytes(4).toString("hex")}`;
const PUBLIC_CERT_KID = "public-cert-only";

const signing = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const certOnly = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const signingJwk = { ...signing.publicKey.export({ format: "jwk" }), kid: KID, alg: "RS256", use: "sig" };
// Access puts an X.509 certificate here; a PEM public key is enough to show the Worker never reads this field.
const certOnlyPem = certOnly.publicKey.export({ format: "pem", type: "spki" });
const CERTS = {
  keys: [signingJwk],
  public_cert: { kid: PUBLIC_CERT_KID, cert: certOnlyPem },
  public_certs: [{ kid: PUBLIC_CERT_KID, cert: certOnlyPem }],
};

const stats = { certsFetches: 0, mints: 0 };
const b64url = (buf) => Buffer.from(buf).toString("base64url");
const part = (obj) => b64url(JSON.stringify(obj));

function mint(q) {
  const now = Math.floor(Date.now() / 1000);
  const alg = q.get("alg") ?? "RS256";
  const kid = q.get("kid") ?? KID;
  const header = { alg, kid, typ: "JWT" };
  const payload = {
    aud: q.has("audString") ? AUD : [q.get("aud") ?? AUD],
    email: "e2e-staging@example.test",
    exp: q.has("expired") ? now - 3600 : now + 3600,
    iat: q.has("expired") ? now - 7200 : now,
    nbf: q.has("future") ? now + 3600 : q.has("expired") ? now - 7200 : now,
    iss: q.get("iss") ?? ISS,
    type: "app",
    identity_nonce: crypto.randomBytes(8).toString("hex"),
    sub: "00000000-0000-4000-8000-00000000e2e0",
    country: "PL",
  };
  const input = `${part(header)}.${part(payload)}`;
  let sig;
  if (alg === "none") sig = Buffer.alloc(0);
  else if (alg === "HS256") sig = crypto.createHmac("sha256", "e2e-stub-hmac").update(input).digest();
  else {
    const key = kid === PUBLIC_CERT_KID ? certOnly.privateKey : signing.privateKey;
    sig = crypto.createSign("RSA-SHA256").update(input).sign(key);
  }
  if (q.has("badsig") && sig.length > 0) sig[sig.length - 1] ^= 0x01;
  return `${input}.${b64url(sig)}`;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", ISS);
  const send = (status, type, body) => {
    res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
    res.end(body);
    console.log(`access-stub ${req.method} ${url.pathname} ${status}`);
  };
  if (req.method !== "GET") return send(405, "text/plain", "GET only\n");
  if (url.pathname === "/cdn-cgi/access/certs") {
    stats.certsFetches++;
    return send(200, "application/json", JSON.stringify(CERTS));
  }
  if (url.pathname === "/mint") {
    stats.mints++;
    return send(200, "text/plain", mint(url.searchParams));
  }
  if (url.pathname === "/stats") return send(200, "application/json", JSON.stringify({ ...stats, port: PORT, iss: ISS, aud: AUD }));
  return send(404, "text/plain", "not found\n");
});

server.listen(PORT, "127.0.0.1", () => console.log(`access-stub on ${ISS} (aud ${AUD}, kid ${KID})`));
