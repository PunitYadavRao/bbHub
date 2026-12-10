import { devEmailEncryptionKey, parseEmailEncryptionKey, threadAlias } from "@bbhub/auth";
import type { CampusSummary, PostCardDto } from "@bbhub/contracts";
import { buildMediaVariantKey, buildPublicMediaUrl } from "@bbhub/media";

export function getSecrets() {
  return {
    betterAuthSecret:
      process.env.BETTER_AUTH_SECRET ??
      "dev-better-auth-secret-change-me-in-production-0000000000000000",
    emailPepper:
      process.env.EMAIL_HMAC_PEPPER ?? "dev-email-pepper-change-me-in-production-0000000000000000",
    aliasSecret:
      process.env.THREAD_ALIAS_SECRET ??
      "dev-thread-alias-secret-change-me-in-production-000000000000",
    /** Null in production when EMAIL_ENCRYPTION_KEY is unset: sign-in emails are then not kept. */
    emailEncryptionKey:
      parseEmailEncryptionKey(process.env.EMAIL_ENCRYPTION_KEY) ??
      (process.env.NODE_ENV === "production" ? null : devEmailEncryptionKey()),
    ipSalt: process.env.IP_HASH_SALT ?? "dev-ip-hash-salt-change-me-in-production-0000000000000000",
    mediaBaseUrl: process.env.NEXT_PUBLIC_MEDIA_URL ?? "http://localhost:4000/media/public",
    turnstileSecret: process.env.TURNSTILE_SECRET_KEY ?? "",
    openAiKey: process.env.OPENAI_API_KEY ?? "",
  };
}

export function buildCampusLogoUrl(
  campusId: string,
  logoKey: string | null,
  mediaBaseUrl: string,
): string {
  if (logoKey) {
    return buildPublicMediaUrl(mediaBaseUrl, logoKey);
  }
  return `${mediaBaseUrl.replace(/\/+$/, "")}/monogram/${campusId}.svg`;
}

export function toCampusSummary(row: {
  id: string;
  slug: string;
  name: string;
  shortName: string | null;
  aliases: string[];
  type: string;
  countryCode: string;
  region: string | null;
  city: string | null;
  tz: string;
  logoKey: string | null;
  website: string | null;
  status: string;
  memberCount: number;
  unlockThreshold: number;
}): CampusSummary {
  const { mediaBaseUrl } = getSecrets();
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    shortName: row.shortName,
    aliases: row.aliases,
    type: row.type as CampusSummary["type"],
    countryCode: row.countryCode,
    region: row.region,
    city: row.city,
    tz: row.tz,
    logoUrl: buildCampusLogoUrl(row.id, row.logoKey, mediaBaseUrl),
    website: row.website,
    status: row.status as CampusSummary["status"],
    memberCount: row.memberCount,
    unlockThreshold: row.unlockThreshold,
  };
}

export function toPostCardDto(
  row: {
    id: string;
    campusId: string;
    campusSlug: string;
    campusName: string;
    authorId: string;
    authorHandle: string | null;
    authorRole: string;
    authorIsOfficial: boolean;
    asHandle: boolean;
    kind: string;
    moduleKey: string | null;
    title: string | null;
    body: string;
    pollOptions: { id: string; label: string; votes: number }[] | null;
    up: number;
    down: number;
    hot: number;
    commentCount: number;
    status: string;
    createdAt: Date;
  },
  mediaRows: Array<{
    id: string;
    keyBase: string;
    width: number;
    height: number;
    thumbhash: string | null;
  }> = [],
): PostCardDto {
  const { aliasSecret, mediaBaseUrl } = getSecrets();
  const useHandle = row.asHandle && Boolean(row.authorHandle);
  const authorLabel = useHandle
    ? `@${row.authorHandle}`
    : threadAlias(row.authorId, row.id, aliasSecret);

  const authorBadges: string[] = ["Verified student"];
  if (useHandle) {
    if (row.authorRole === "campus_mod") authorBadges.push("Campus mod");
    if (row.authorIsOfficial) authorBadges.push("Official");
  }

  return {
    id: row.id,
    campusId: row.campusId,
    campusSlug: row.campusSlug,
    campusName: row.campusName,
    kind: row.kind as PostCardDto["kind"],
    moduleKey: row.moduleKey,
    title: row.title,
    body: row.body,
    asHandle: useHandle,
    authorLabel,
    authorBadges,
    media: mediaRows.map((m) => ({
      id: m.id,
      url480: buildPublicMediaUrl(mediaBaseUrl, buildMediaVariantKey(m.keyBase, "480")),
      url1080: buildPublicMediaUrl(mediaBaseUrl, buildMediaVariantKey(m.keyBase, "1080")),
      width: m.width,
      height: m.height,
      thumbhash: m.thumbhash,
    })),
    pollOptions: row.pollOptions,
    up: row.up,
    down: row.down,
    // Shown to people, so never below zero.
    score: Math.max(0, row.up - row.down),
    hot: row.hot,
    commentCount: row.commentCount,
    status: row.status as PostCardDto["status"],
    createdAt: row.createdAt.toISOString(),
  };
}
