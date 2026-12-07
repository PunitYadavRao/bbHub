import { authorNotShadowbanned } from "@bbhub/db";
import { eq, or, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

/**
 * Shadowban rule for every public read: content by a shadowbanned author is visible to that
 * author and nobody else. Pass the content's author column and the viewer's id (null when
 * signed out). Staff review hidden content through /admin, never through these routes.
 */
export function visibleToViewer(authorId: AnyPgColumn, viewerId: string | null | undefined): SQL {
  const notShadowbanned = authorNotShadowbanned(authorId);
  return viewerId ? or(notShadowbanned, eq(authorId, viewerId))! : notShadowbanned;
}
