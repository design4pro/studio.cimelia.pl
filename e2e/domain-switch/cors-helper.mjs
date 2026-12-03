// LOCAL SMOKE ONLY: row L7 (U10) of e2e/domain-switch.smoke.md. A tiny page server on :5282 that gives the browser
// a third origin to fetch from, plus one control redirect WITHOUT CORS headers.
//   GET /            → an empty HTML page (the "browser MCP client" origin: http://localhost:5282)
//   GET /nocors-308  → 308 to the canonical protected-resource metadata, with no CORS headers (control).
// The redirect target is fixed here, never taken from the request. Listens on loopback only (IPv4 and IPv6, so
// both http://localhost:5282 and http://127.0.0.1:5282 reach it; they are two different origins).
// Usage: node e2e/domain-switch/cors-helper.mjs
import http from "node:http";

const PORT = 5282;
const TARGET = "http://localhost:5281/.well-known/oauth-protected-resource/mcp";
const handler = (req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  if (req.method === "GET" && path === "/") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return res.end("<!doctype html><title>domain-switch cors helper</title><p>L7</p>");
  }
  if (path === "/nocors-308") {
    res.writeHead(308, { location: TARGET });
    return res.end();
  }
  res.writeHead(404);
  res.end();
};
for (const host of ["127.0.0.1", "::1"]) {
  http.createServer(handler).listen(PORT, host, () => console.log(`cors-helper on ${host}:${PORT}`));
}
