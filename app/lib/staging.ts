import { createContext, useContext } from "react";

/**
 * Whether this deployment is staging (plan docs/plans/studio-staging.md §3.4). A boolean only: the Access config
 * stays on the server.
 *
 * Not loader data: when no route matches (an unknown URL) React Router runs no loader, and Layout and the root
 * ErrorBoundary still need it. So the document renderers provide it: app/entry.server.tsx from getAppEnv(), and
 * app/entry.client.tsx from the STAGING_ATTR attribute that Layout puts on <html> in the server render.
 */
export const StagingContext = createContext(false);

/** Set on <html> only on staging; the client reads it before hydrating. */
export const STAGING_ATTR = "data-staging";

export function useIsStaging() {
  return useContext(StagingContext);
}
