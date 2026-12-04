import { and, eq, lte, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { oauthAccessToken, oauthConsent, oauthRefreshToken } from "../db/schema";
import { InventoryError } from "./items";

/** A token row older than its pair's consent by at most this much still counts as covered (clock slack). */
const SLACK_MS = 5000;

/**
 * Connected apps (OAuth grants) of one user: ending one app's access, and the checks `/mcp` and the
 * token endpoint run before they hand out or accept a token (plan docs/plans/oauth-revoke-tokens.md §3.3).
 *
 * The tables belong to Better Auth's OAuth provider. No supported API ends one user's grant for one
 * client, so this module deletes the rows the way the library's internal `invalidateRefreshFamily` does.
 * Every statement is scoped by `user_id`; `clientId` comes from the user's own consent row or a
 * verified token, never from request input.
 *
 * These reads must see a revoke that committed a moment ago. Never move them to `withSession` unless
 * the session starts with `"first-primary"`.
 */
export function connectedAppService(db: Db, userId: string) {
  /**
   * Deletes this user's token rows that no consent covers, across every client: the pair (user, row's
   * client) has no consent, or its consent is more than SLACK_MS newer than the row. Clients that skip
   * consent are left alone. Access tokens first, so the `refresh_id` cascade never matters.
   */
  function sweepStatements() {
    const uncovered = (table: typeof oauthAccessToken | typeof oauthRefreshToken) =>
      and(
        eq(table.userId, userId),
        sql`${table.clientId} NOT IN (SELECT client_id FROM oauth_client WHERE skip_consent = 1)`,
        sql`NOT EXISTS (
          SELECT 1 FROM oauth_consent c
          WHERE c.user_id = ${userId} AND c.client_id = ${table.clientId}
            AND c.created_at <= ${table.createdAt} + ${SLACK_MS})`,
      );
    return [
      db.delete(oauthAccessToken).where(uncovered(oauthAccessToken)),
      db.delete(oauthRefreshToken).where(uncovered(oauthRefreshToken)),
    ] as const;
  }

  return {
    /**
     * Settings → Disconnect. Ends one app's access for this user: its token rows and every consent the
     * user has for it, in one batch (one transaction). InventoryError("not_found") if the consent is
     * missing or not this user's.
     */
    async revoke(consentId: string): Promise<{ clientId: string }> {
      const [row] = await db
        .select({ clientId: oauthConsent.clientId })
        .from(oauthConsent)
        .where(and(eq(oauthConsent.id, consentId), eq(oauthConsent.userId, userId)));
      if (!row) throw new InventoryError("not_found", "Connected app not found");
      const { clientId } = row;
      await db.batch([
        db.delete(oauthAccessToken).where(and(eq(oauthAccessToken.userId, userId), eq(oauthAccessToken.clientId, clientId))),
        db.delete(oauthRefreshToken).where(and(eq(oauthRefreshToken.userId, userId), eq(oauthRefreshToken.clientId, clientId))),
        db.delete(oauthConsent).where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId))),
      ]);
      return { clientId };
    },

    /**
     * `/mcp`. True if this user has a consent for the client created at or before (issuedAt + 5) s,
     * so a token issued before a reconnect does not pass on the new consent. `issuedAt` is the JWT's
     * `iat` in seconds. Throws on a D1 error; never caches.
     */
    async isGranted(clientId: string, issuedAt: number): Promise<boolean> {
      const bound = new Date(issuedAt * 1000 + SLACK_MS);
      const rows = await db
        .select({ one: sql<number>`1` })
        .from(oauthConsent)
        .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId), lte(oauthConsent.createdAt, bound)))
        .limit(1);
      return rows.length > 0;
    },

    /**
     * Token endpoint. One batch: sweep this user's leftover token rows, then report whether a consent
     * for the client exists. When none exists, the sweep has already deleted the pair's token rows.
     * Throws on a D1 error.
     */
    async confirmGrant(clientId: string): Promise<boolean> {
      const [, , consent] = await db.batch([
        ...sweepStatements(),
        db
          .select({ one: sql<number>`1` })
          .from(oauthConsent)
          .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)))
          .limit(1),
      ]);
      return consent.length > 0;
    },

    /** Consent endpoint. Deletes this user's token rows that no consent covers. */
    async sweep(): Promise<void> {
      await db.batch([...sweepStatements()]);
    },
  };
}

export type ConnectedAppService = ReturnType<typeof connectedAppService>;
