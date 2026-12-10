import { loadavg } from "node:os";

/** Why a run at this load is refused, or null when it may start. */
export function loadRefusal(load: number, env: Record<string, string | undefined>): string | null {
  if (env.CI || env.E2E_ANY_LOAD || load <= 30) return null;
  return `Load average ${Math.round(load)} is above 30: run e2e later or let CI run it (E2E_ANY_LOAD=1 overrides).`;
}

/**
 * Playwright globalSetup. A local run above load 30 fails on timeouts, not on the code. CI runs the suite either way.
 * Playwright starts the top-level `webServer` before this, so a refusal still costs one dev-server start.
 */
export default function loadGate() {
  const refusal = loadRefusal(loadavg()[0]!, process.env);
  if (refusal) throw new Error(refusal);
}
