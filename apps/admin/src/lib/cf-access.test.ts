import { beforeEach, describe, expect, it } from "vitest";
import { accessCheckRequired, resetAccessKeyCache, verifyAccessJwt } from "./cf-access";

const TEAM = "team-test.cloudflareaccess.com";
const AUD = "aud-test-123";

function b64url(data: ArrayBuffer | Uint8Array | string) {
  const bytes =
    typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data as ArrayBuffer);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function keyPair() {
  return crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
}

async function sign(
  privateKey: CryptoKey,
  claims: Record<string, unknown>,
  header: Record<string, unknown> = { alg: "RS256", kid: "k1", typ: "JWT" },
) {
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    new TextEncoder().encode(input),
  );
  return `${input}.${b64url(sig)}`;
}

describe("Cloudflare Access pass verification", () => {
  let pair: CryptoKeyPair;
  let certsFetch: typeof fetch;
  let calls = 0;
  const now = Date.UTC(2026, 11, 8, 12);
  const good = () => ({
    aud: [AUD],
    iss: `https://${TEAM}`,
    exp: Math.floor(now / 1000) + 600,
    nbf: Math.floor(now / 1000) - 10,
    email: "someone@example.com",
  });
  const verify = (token: string | null) =>
    verifyAccessJwt(token, { teamDomain: TEAM, aud: AUD, fetchImpl: certsFetch, now });

  beforeEach(async () => {
    resetAccessKeyCache();
    calls = 0;
    pair ??= await keyPair();
    const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    certsFetch = (async (url: string) => {
      calls += 1;
      expect(url).toBe(`https://${TEAM}/cdn-cgi/access/certs`);
      return new Response(JSON.stringify({ keys: [{ ...jwk, kid: "k1", alg: "RS256" }] }));
    }) as unknown as typeof fetch;
  });

  it("accepts a genuine pass and caches the team keys", async () => {
    expect(await verify(await sign(pair.privateKey, good()))).toEqual({ ok: true });
    expect(await verify(await sign(pair.privateKey, good()))).toEqual({ ok: true });
    expect(calls).toBe(1);
  });

  it("rejects a missing, malformed or forged pass", async () => {
    expect(await verify(null)).toMatchObject({ ok: false, reason: "missing" });
    expect(await verify("not-a-jwt")).toMatchObject({ ok: false, reason: "malformed" });
    const other = await keyPair();
    expect(await verify(await sign(other.privateKey, good()))).toMatchObject({
      ok: false,
      reason: "bad_signature",
    });
    const token = await sign(pair.privateKey, good());
    const [h, , s] = token.split(".");
    const tampered = `${h}.${b64url(JSON.stringify({ ...good(), email: "attacker@example.com" }))}.${s}`;
    expect(await verify(tampered)).toMatchObject({ ok: false, reason: "bad_signature" });
  });

  it("rejects a pass for another app, another team, or one that expired", async () => {
    expect(
      await verify(await sign(pair.privateKey, { ...good(), aud: ["other-app"] })),
    ).toMatchObject({
      reason: "wrong_audience",
    });
    expect(
      await verify(
        await sign(pair.privateKey, { ...good(), iss: "https://evil.cloudflareaccess.com" }),
      ),
    ).toMatchObject({ reason: "wrong_issuer" });
    expect(
      await verify(await sign(pair.privateKey, { ...good(), exp: Math.floor(now / 1000) - 1 })),
    ).toMatchObject({ reason: "expired" });
  });

  it("rejects other algorithms and unknown keys", async () => {
    expect(
      await verify(await sign(pair.privateKey, good(), { alg: "none", kid: "k1" })),
    ).toMatchObject({ reason: "bad_header" });
    expect(
      await verify(await sign(pair.privateKey, good(), { alg: "RS256", kid: "rotated" })),
    ).toMatchObject({ reason: "unknown_key" });
    expect(calls).toBe(2);
  });

  it("enforces only on the production deployment unless forced", () => {
    expect(accessCheckRequired({ VERCEL_ENV: "production" })).toBe(true);
    expect(accessCheckRequired({ VERCEL_ENV: "preview" })).toBe(false);
    expect(accessCheckRequired({})).toBe(false);
    expect(accessCheckRequired({ CLOUDFLARE_ACCESS_ENFORCE: "1" })).toBe(true);
  });
});
