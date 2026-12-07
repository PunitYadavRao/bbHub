/**
 * Verifies Cloudflare Access's signed pass (the `Cf-Access-Jwt-Assertion` header) so the admin
 * app trusts only requests that really came through admin.bbhub.app's Access policy. Uses the
 * Web Crypto API (RS256) and the team's public signing keys; no extra packages.
 *
 * The team domain and application AUD tag are public identifiers, not secrets. They can be
 * overridden with CLOUDFLARE_ACCESS_TEAM_DOMAIN and CLOUDFLARE_ACCESS_AUD.
 */

export const ACCESS_TEAM_DOMAIN =
  process.env.CLOUDFLARE_ACCESS_TEAM_DOMAIN ?? "billowing-dawn-6ece.cloudflareaccess.com";
export const ACCESS_AUD =
  process.env.CLOUDFLARE_ACCESS_AUD ??
  "76ef2c15db8127cc113750d7e52c11ddce4a5d01a586ba9846bd5487326f48db";

/** Enforced on the production deployment; local dev and Vercel previews are not behind Access. */
export function accessCheckRequired(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.VERCEL_ENV === "production" || env.CLOUDFLARE_ACCESS_ENFORCE === "1";
}

type Jwk = JsonWebKey & { kid?: string };
type AccessClaims = { aud?: string | string[]; iss?: string; exp?: number; nbf?: number };

const KEY_CACHE_MS = 10 * 60 * 1000;
let cached: { teamDomain: string; at: number; keys: Map<string, CryptoKey> } | null = null;

function base64UrlDecode(part: string): Uint8Array<ArrayBuffer> {
  const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeJson<T>(part: string): T {
  return JSON.parse(new TextDecoder().decode(base64UrlDecode(part))) as T;
}

async function signingKeys(
  teamDomain: string,
  fetchImpl: typeof fetch,
  now: number,
  forceRefresh: boolean,
): Promise<Map<string, CryptoKey>> {
  if (
    !forceRefresh &&
    cached &&
    cached.teamDomain === teamDomain &&
    now - cached.at < KEY_CACHE_MS
  ) {
    return cached.keys;
  }
  const res = await fetchImpl(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`Access certs ${res.status}`);
  const { keys = [] } = (await res.json()) as { keys?: Jwk[] };
  const map = new Map<string, CryptoKey>();
  for (const jwk of keys) {
    if (!jwk.kid || jwk.kty !== "RSA") continue;
    map.set(
      jwk.kid,
      await crypto.subtle.importKey(
        "jwk",
        jwk,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"],
      ),
    );
  }
  cached = { teamDomain, at: now, keys: map };
  return map;
}

/** Test hook: forget cached signing keys. */
export function resetAccessKeyCache() {
  cached = null;
}

export type AccessVerdict = { ok: true } | { ok: false; reason: string };

export async function verifyAccessJwt(
  token: string | null | undefined,
  opts: {
    teamDomain?: string;
    aud?: string;
    fetchImpl?: typeof fetch;
    now?: number;
  } = {},
): Promise<AccessVerdict> {
  const teamDomain = opts.teamDomain ?? ACCESS_TEAM_DOMAIN;
  const aud = opts.aud ?? ACCESS_AUD;
  const now = opts.now ?? Date.now();
  if (!token) return { ok: false, reason: "missing" };

  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed" };
  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];

  let header: { alg?: string; kid?: string };
  let claims: AccessClaims;
  try {
    header = decodeJson(headerPart);
    claims = decodeJson(payloadPart);
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (header.alg !== "RS256" || !header.kid) return { ok: false, reason: "bad_header" };

  let keys: Map<string, CryptoKey>;
  try {
    keys = await signingKeys(teamDomain, opts.fetchImpl ?? fetch, now, false);
    // Cloudflare rotates keys; refresh once if this one is new to us.
    if (!keys.has(header.kid))
      keys = await signingKeys(teamDomain, opts.fetchImpl ?? fetch, now, true);
  } catch {
    return { ok: false, reason: "certs_unavailable" };
  }
  const key = keys.get(header.kid);
  if (!key) return { ok: false, reason: "unknown_key" };

  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    base64UrlDecode(signaturePart),
    new TextEncoder().encode(`${headerPart}.${payloadPart}`),
  );
  if (!valid) return { ok: false, reason: "bad_signature" };

  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(aud)) return { ok: false, reason: "wrong_audience" };
  if (claims.iss !== `https://${teamDomain}`) return { ok: false, reason: "wrong_issuer" };
  const nowSec = Math.floor(now / 1000);
  if (typeof claims.exp !== "number" || claims.exp <= nowSec)
    return { ok: false, reason: "expired" };
  if (typeof claims.nbf === "number" && claims.nbf > nowSec + 60) {
    return { ok: false, reason: "not_yet_valid" };
  }
  return { ok: true };
}
