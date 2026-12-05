import type { MeProfile } from "@bbhub/contracts";

/**
 * A layout hint, not a credential. The session cookie lives on the API's domain, so the web
 * server can't see who is signed in. The browser writes this small cookie on the web domain
 * once /me/state says "verified member of X", and the server reads it to pick the signed-in
 * layout on first paint. Every write still goes through the API, which checks the real session.
 * It holds only the campus (no user id, no email).
 */
export const MEMBER_HINT_COOKIE = "bbhub_member";
/** Which /home tab the visitor last picked: "campus" or "global". */
export const HOME_TAB_COOKIE = "bbhub_home_tab";

export type MemberHint = { campusId: string; campusSlug: string; campusName: string };
export type HomeTab = "campus" | "global";

const MAX_AGE = 30 * 24 * 60 * 60;

export function parseMemberHint(raw: string | undefined): MemberHint | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(decodeURIComponent(raw)) as Partial<MemberHint>;
    if (
      typeof value.campusId === "string" &&
      typeof value.campusSlug === "string" &&
      typeof value.campusName === "string" &&
      /^[a-z0-9-]{1,120}$/.test(value.campusSlug)
    ) {
      return {
        campusId: value.campusId,
        campusSlug: value.campusSlug,
        campusName: value.campusName.slice(0, 120),
      };
    }
  } catch {}
  return null;
}

export function parseHomeTab(raw: string | undefined): HomeTab {
  return raw === "global" ? "global" : "campus";
}

function writeCookie(name: string, value: string, maxAge: number) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${name}=${value}; path=/; max-age=${maxAge}; samesite=lax${secure}`;
}

/** Browser only: store the hint, or clear it when `hint` is null. */
export function writeMemberHint(hint: MemberHint | null) {
  if (hint) writeCookie(MEMBER_HINT_COOKIE, encodeURIComponent(JSON.stringify(hint)), MAX_AGE);
  else writeCookie(MEMBER_HINT_COOKIE, "", 0);
}

/** Browser only. */
export function writeHomeTab(tab: HomeTab) {
  writeCookie(HOME_TAB_COOKIE, tab, MAX_AGE);
}

/** Browser only: the hint as currently stored. */
export function readMemberHint(): MemberHint | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${MEMBER_HINT_COOKIE}=([^;]*)`));
  return parseMemberHint(match?.[1]);
}

export function sameHint(a: MemberHint | null, b: MemberHint | null) {
  return a?.campusId === b?.campusId && a?.campusSlug === b?.campusSlug;
}

/** The hint for a /me/state answer: their primary campus, or null if not a verified member. */
export function hintFromMe(me: MeProfile | null): MemberHint | null {
  if (!me?.authenticated || !me.user) return null;
  const campus = me.user.memberships.find((m) => m.isPrimary) ?? me.user.memberships[0];
  return campus
    ? { campusId: campus.campusId, campusSlug: campus.campusSlug, campusName: campus.campusName }
    : null;
}
