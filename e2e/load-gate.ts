import { loadavg } from "node:os";

const MAX_LOAD = 30;

/** Why a run at this load is refused, or null when it may start. */
export function loadRefusal(load: number, env: Record<string, string | undefined>): string | null {
  if (env.CI || env.E2E_ANY_LOAD || load <= MAX_LOAD) return null;
  return `Load average ${load.toFixed(1)} is above ${MAX_LOAD}: run e2e later or let CI run it (E2E_ANY_LOAD=1 overrides).`;
}

/**
 * A local run above MAX_LOAD fails on timeouts, not on the code. CI runs the suite either way.
 * playwright.config.ts calls this as it loads: `globalSetup` would be too late, because Playwright starts `webServer` first.
 * The workers load the config again and inherit E2E_LOAD_CHECKED, so load rising during a run never fails it midway.
 */
export function checkLoad() {
  if (process.env.E2E_LOAD_CHECKED) return;
  const refusal = loadRefusal(loadavg()[0]!, process.env);
  if (refusal) throw new Error(refusal);
  process.env.E2E_LOAD_CHECKED = "1";
}
