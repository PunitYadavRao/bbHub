import { createHmac } from "node:crypto";
import { hasAdminRole } from "@bbhub/config";
import { type BbhubDb, schema, uuidv7 } from "@bbhub/db";
import { getSecrets } from "./dto.js";
import type { ActorContext } from "./middleware.js";
import type { DbOrTx } from "./moderation-events.js";

/**
 * Campuses this admin may moderate: null = every campus (staff), otherwise the listed ones.
 * Campus mods moderate their primary campus; one with no membership gets an empty list.
 */
export function moderationCampusScope(actor: ActorContext): string[] | null {
  if (hasAdminRole(actor.role, "staff")) return null;
  const primary = actor.memberships.find((m) => m.isPrimary) ?? actor.memberships[0];
  return primary ? [primary.campusId] : [];
}

export function inCampusScope(scope: string[] | null, campusId: string): boolean {
  return scope === null || scope.includes(campusId);
}

/**
 * A stable label for an author ("Author #3FA9C1") so moderators can see that two items came from
 * the same person without learning who. Keyed with a server secret, so it can't be recomputed
 * from a user id outside the server.
 */
export function opaqueAuthorRef(authorId: string): string {
  const digest = createHmac("sha256", getSecrets().aliasSecret)
    .update(`author-ref:${authorId}`)
    .digest("hex");
  return `Author #${digest.slice(0, 6).toUpperCase()}`;
}

/** Appends one row to the admin audit_log (kept alongside moderation_events). */
export async function writeAudit(
  db: BbhubDb | DbOrTx,
  params: {
    actorId: string;
    action: string;
    targetType: string;
    targetId: string;
    before?: unknown;
    after?: unknown;
    reason: string;
    ipHash: string;
  },
) {
  await db.insert(schema.auditLog).values({
    id: uuidv7(),
    actorId: params.actorId,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    before: params.before ?? null,
    after: params.after ?? null,
    reason: params.reason,
    ipHash: params.ipHash,
  });
}
