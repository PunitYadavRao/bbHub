import {
  computeEmailHmac,
  constantTimeEqualHex,
  domainMatchesAllowed,
  extractEmailDomain,
  generateCandidateHandles,
  generateOtpCode,
  generateSessionToken,
  getRegistrableDomain,
  hashOtpCode,
  hashSessionToken,
  isBlockedPersonalOrDisposableDomain,
  normalizeHandle,
  validateHandleFormat,
  verifyGoogleWorkspaceToken,
  verifyTurnstileToken,
} from "@bbhub/auth";
import { OTP_CONFIG, RANKING_CONFIG } from "@bbhub/config";
import {
  idCardVerificationInputSchema,
  pickHandleInputSchema,
  proposeDomainInputSchema,
  sendOtpInputSchema,
  verifyOtpInputSchema,
  vouchApproveInputSchema,
  vouchRequestInputSchema,
} from "@bbhub/contracts";
import { getDb, schema, uuidv7 } from "@bbhub/db";
import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { getSecrets } from "../lib/dto.js";
import { sendOtpEmail } from "../lib/mailer.js";
import {
  type ApiEnv,
  assertCampusMember,
  rateLimit,
  requireVerified,
  SESSION_COOKIE_NAME,
} from "../lib/middleware.js";
import { getHotStore } from "../lib/store.js";
import { rememberSignInEmail } from "../lib/user-emails.js";

export const authRoute = new Hono<ApiEnv>();

/** Step 1: Send 6-digit OTP to any college email mapped to a campus */
authRoute.post("/otp/send", zValidator("json", sendOtpInputSchema), async (c) => {
  const { email, campusId, turnstileToken } = c.req.valid("json");
  const secrets = getSecrets();
  const store = getHotStore();
  const ipHash = c.get("ipHash");

  const turnstile = await verifyTurnstileToken({
    token: turnstileToken,
    secretKey: secrets.turnstileSecret,
  });
  if (!turnstile.ok) {
    return c.json({ error: turnstile.error ?? "Bot check failed" }, 400);
  }

  const domain = extractEmailDomain(email);
  if (!domain) {
    return c.json({ error: "Enter a valid email address." }, 400);
  }
  if (isBlockedPersonalOrDisposableDomain(domain)) {
    return c.json(
      { error: "Personal and disposable email domains cannot be used. Use your college email." },
      400,
    );
  }

  const emailHmac = computeEmailHmac(email, secrets.emailPepper);

  // Rate limits: 3 per email per hour, 10 per IP per hour
  const [emailCount, ipCount] = await Promise.all([
    store.incrWindow(`otp:email:${emailHmac}`, 3600),
    store.incrWindow(`otp:ip:${ipHash}`, 3600),
  ]);
  if (emailCount > OTP_CONFIG.perEmailPerHour) {
    return c.json({ error: "Too many codes sent to this email. Wait an hour." }, 429);
  }
  if (ipCount > OTP_CONFIG.perIpPerHour) {
    return c.json({ error: "Too many verification requests from this network." }, 429);
  }

  const db = getDb();
  const regDomain = getRegistrableDomain(domain);
  const candidateDomains = await db
    .select({
      domain: schema.campusDomains.domain,
      status: schema.campusDomains.status,
      kind: schema.campusDomains.kind,
      campusId: schema.campusDomains.campusId,
      campusName: schema.campuses.name,
      campusSlug: schema.campuses.slug,
    })
    .from(schema.campusDomains)
    .innerJoin(schema.campuses, eq(schema.campuses.id, schema.campusDomains.campusId))
    .where(
      campusId
        ? eq(schema.campusDomains.campusId, campusId)
        : sql`${schema.campusDomains.status} <> 'blocked'`,
    );

  const matched = candidateDomains.find(
    (d) =>
      d.status !== "blocked" &&
      (domainMatchesAllowed(domain, d.domain) || (regDomain && d.domain === regDomain)),
  );

  if (!matched) {
    return c.json(
      {
        error: "We do not recognize this college domain yet.",
        code: "UNKNOWN_DOMAIN",
        domain,
      },
      404,
    );
  }

  const code = generateOtpCode();
  const codeHash = hashOtpCode(code, emailHmac, secrets.emailPepper);
  const expiresAt = new Date(Date.now() + OTP_CONFIG.ttlSeconds * 1000);

  await db.insert(schema.otpChallenges).values({
    id: uuidv7(),
    emailHmac,
    campusId: matched.campusId,
    domain,
    codeHash,
    expiresAt,
  });

  await sendOtpEmail({
    to: email.trim().toLowerCase(),
    code,
    campusName: matched.campusName,
  });

  return c.json({
    ok: true,
    campusId: matched.campusId,
    campusName: matched.campusName,
    campusSlug: matched.campusSlug,
    expiresInSeconds: OTP_CONFIG.ttlSeconds,
    // Helpful only in local non-prod dev if Mailpit isn't checked
    ...(process.env.NODE_ENV !== "production" && process.env.EXPOSE_DEV_OTP === "true"
      ? { devCode: code }
      : {}),
  });
});

/** Step 2: Verify 6-digit OTP, issue 90-day httpOnly session cookie, unlock campus at N members */
authRoute.post("/otp/verify", zValidator("json", verifyOtpInputSchema), async (c) => {
  const { email, code, campusId } = c.req.valid("json");
  const secrets = getSecrets();
  const emailHmac = computeEmailHmac(email, secrets.emailPepper);
  const db = getDb();
  const now = new Date();

  const [challenge] = await db
    .select()
    .from(schema.otpChallenges)
    .where(
      and(
        eq(schema.otpChallenges.emailHmac, emailHmac),
        isNull(schema.otpChallenges.consumedAt),
        campusId ? eq(schema.otpChallenges.campusId, campusId) : undefined,
      ),
    )
    .orderBy(desc(schema.otpChallenges.createdAt))
    .limit(1);

  if (!challenge) {
    return c.json({ error: "No active verification code found. Request a new one." }, 400);
  }
  if (challenge.lockedUntil && challenge.lockedUntil > now) {
    return c.json({ error: "Too many wrong attempts. Try again in 1 hour." }, 429);
  }
  if (challenge.expiresAt <= now) {
    return c.json({ error: "Code expired. Request a fresh 6-digit code." }, 400);
  }

  const candidateHash = hashOtpCode(code, emailHmac, secrets.emailPepper);
  if (!constantTimeEqualHex(challenge.codeHash, candidateHash)) {
    const nextAttempts = challenge.attempts + 1;
    const lockedUntil =
      nextAttempts >= OTP_CONFIG.maxAttempts
        ? new Date(Date.now() + OTP_CONFIG.lockSeconds * 1000)
        : null;

    await db
      .update(schema.otpChallenges)
      .set({ attempts: nextAttempts, lockedUntil })
      .where(eq(schema.otpChallenges.id, challenge.id));

    return c.json(
      {
        error: lockedUntil
          ? "Too many wrong attempts. Locked for 1 hour."
          : `Incorrect code. ${OTP_CONFIG.maxAttempts - nextAttempts} tries left.`,
      },
      400,
    );
  }

  // Mark challenge consumed
  await db
    .update(schema.otpChallenges)
    .set({ consumedAt: now })
    .where(eq(schema.otpChallenges.id, challenge.id));

  // Find or create the account by email_hmac; the email itself is kept only encrypted
  let [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.emailHmac, emailHmac))
    .limit(1);

  let isNewUser = false;
  if (!user) {
    isNewUser = true;
    const newId = uuidv7();
    const [inserted] = await db
      .insert(schema.users)
      .values({
        id: newId,
        emailHmac,
        role: "user",
        status: "active",
        trustLevel: 0,
        karma: 0,
      })
      .returning();
    user = inserted!;
  }
  await rememberSignInEmail(db, user.id, email);

  if (user.status === "banned") {
    return c.json({ error: "This account has been suspended." }, 403);
  }

  // Upsert membership & track campus unlock progress
  const oneYearOut = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const [existingMembership] = await db
    .select()
    .from(schema.memberships)
    .where(
      and(
        eq(schema.memberships.userId, user.id),
        eq(schema.memberships.campusId, challenge.campusId),
      ),
    )
    .limit(1);

  if (!existingMembership) {
    await db.insert(schema.memberships).values({
      id: uuidv7(),
      userId: user.id,
      campusId: challenge.campusId,
      method: "email",
      kind: "student",
      verifiedAt: now,
      expiresAt: oneYearOut,
      isPrimary: true,
    });

    await db.execute(sql`
      UPDATE campuses
      SET
        member_count = member_count + 1,
        status = CASE WHEN status = 'seeded' AND member_count + 1 >= unlock_threshold THEN 'live' ELSE status END,
        updated_at = now()
      WHERE id = ${challenge.campusId}
    `);
  } else {
    await db
      .update(schema.memberships)
      .set({ verifiedAt: now, expiresAt: oneYearOut })
      .where(eq(schema.memberships.id, existingMembership.id));
  }

  // Speed up pending domain trust when 3 distinct OTPs verify on the same domain
  await db.execute(sql`
    UPDATE campus_domains
    SET
      otp_verified_count = otp_verified_count + 1,
      status = CASE WHEN status = 'pending' AND otp_verified_count + 1 >= 3 THEN 'active' ELSE status END
    WHERE domain = ${challenge.domain}
  `);

  // Create 90-day session cookie
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken, secrets.betterAuthSecret);
  const expiresAt = new Date(Date.now() + RANKING_CONFIG.sessionTtlDays * 24 * 60 * 60 * 1000);

  await db.insert(schema.sessions).values({
    id: uuidv7(),
    userId: user.id,
    tokenHash,
    ipHash: c.get("ipHash"),
    userAgent: c.req.header("user-agent")?.slice(0, 200) ?? null,
    expiresAt,
  });

  setCookie(c, SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "Lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: RANKING_CONFIG.sessionTtlDays * 24 * 60 * 60,
  });

  const [campus] = await db
    .select()
    .from(schema.campuses)
    .where(eq(schema.campuses.id, challenge.campusId))
    .limit(1);

  return c.json({
    ok: true,
    isNewUser,
    needsHandle: !user.handle,
    suggestedHandles: !user.handle ? generateCandidateHandles(4) : [],
    campusSlug: campus?.slug ?? null,
    campusStatus: campus?.status ?? null,
  });
});

/** Step 3: Pick optional handle (3..20 chars) or skip for alias-only posting */
authRoute.post("/handle", requireVerified, zValidator("json", pickHandleInputSchema), async (c) => {
  const actor = c.get("actor")!;
  const { handle, avatarId } = c.req.valid("json");
  const db = getDb();

  if (handle === null) {
    await db
      .update(schema.users)
      .set({ avatarId: avatarId ?? null, updatedAt: new Date() })
      .where(eq(schema.users.id, actor.userId));
    return c.json({ ok: true, handle: null });
  }

  const check = validateHandleFormat(handle);
  // `"reason" in check` narrows without strict mode too (Vercel's TypeScript check is not strict).
  if (!check.valid && "reason" in check) {
    return c.json({ error: check.reason }, 400);
  }

  const normalized = normalizeHandle(handle);
  const [taken] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.handle, normalized))
    .limit(1);

  if (taken && taken.id !== actor.userId) {
    return c.json({ error: "That handle is already taken." }, 409);
  }

  await db
    .update(schema.users)
    .set({ handle: normalized, avatarId: avatarId ?? null, updatedAt: new Date() })
    .where(eq(schema.users.id, actor.userId));

  return c.json({ ok: true, handle: normalized });
});

authRoute.get("/handle/suggest", async (c) => {
  return c.json({ handles: generateCandidateHandles(5) });
});

authRoute.get("/avatars", async (c) => {
  const db = getDb();
  const avatars = await db
    .select()
    .from(schema.presetAvatars)
    .orderBy(schema.presetAvatars.sortOrder);
  return c.json({ avatars });
});

authRoute.post("/logout", async (c) => {
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
  return c.json({ ok: true });
});

/** Helper: resolves existing user or creates a pending unverified-domain user session */
async function ensureActorForFallback(c: Context<ApiEnv>): Promise<string> {
  const existing = c.get("actor");
  if (existing) return existing.userId;

  const db = getDb();
  const secrets = getSecrets();
  const userId = uuidv7();
  await db.insert(schema.users).values({
    id: userId,
    emailHmac: `pending:${userId}`,
    role: "user",
    status: "active",
    trustLevel: 0,
    karma: 0,
  });

  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken, secrets.betterAuthSecret);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await db.insert(schema.sessions).values({
    id: uuidv7(),
    userId,
    tokenHash,
    ipHash: c.get("ipHash"),
    expiresAt,
  });
  setCookie(c, SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "Lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  });
  return userId;
}

/** Fallback 1: Propose an unknown campus email domain */
authRoute.post(
  "/verification/domain",
  rateLimit("propose-domain", 5, 3600),
  zValidator("json", proposeDomainInputSchema),
  async (c) => {
    const userId = await ensureActorForFallback(c);
    const input = c.req.valid("json");
    if (isBlockedPersonalOrDisposableDomain(input.domain)) {
      return c.json({ error: "Personal or disposable domains cannot be proposed." }, 400);
    }

    const db = getDb();
    await db
      .insert(schema.campusDomains)
      .values({
        domain: input.domain,
        campusId: input.campusId,
        kind: input.kind,
        status: "pending",
        source: "user_proposed",
      })
      .onConflictDoNothing();

    const id = uuidv7();
    await db.insert(schema.verificationRequests).values({
      id,
      userId,
      campusId: input.campusId,
      method: "domain_proposal",
      proposedDomain: input.domain,
      status: "pending",
    });

    return c.json({ ok: true, requestId: id }, 201);
  },
);

/** Fallback 2: Submit ID card verification request (stored in private bucket) */
authRoute.post(
  "/verification/id-card",
  rateLimit("id-card", 3, 86400),
  zValidator("json", idCardVerificationInputSchema),
  async (c) => {
    const userId = await ensureActorForFallback(c);
    const input = c.req.valid("json");
    const db = getDb();
    const id = uuidv7();
    await db.insert(schema.verificationRequests).values({
      id,
      userId,
      campusId: input.campusId,
      method: "id_card",
      evidenceKey: input.evidenceKey,
      note: input.note ?? null,
      status: "pending",
    });

    return c.json({ ok: true, requestId: id }, 201);
  },
);

/** Fallback 3: Request vouch from 2 verified members of that campus */
authRoute.post("/verification/vouch", zValidator("json", vouchRequestInputSchema), async (c) => {
  const userId = await ensureActorForFallback(c);
  const input = c.req.valid("json");
  const db = getDb();
  const id = uuidv7();
  await db.insert(schema.verificationRequests).values({
    id,
    userId,
    campusId: input.campusId,
    method: "vouch",
    note: input.note ?? null,
    status: "pending",
  });
  return c.json({ ok: true, requestId: id }, 201);
});

authRoute.get("/verification/vouch/pending", requireVerified, async (c) => {
  const actor = c.get("actor")!;
  const campusId = c.req.query("campusId") ?? actor.memberships[0]?.campusId;
  if (campusId && !assertCampusMember(actor, campusId)) {
    return c.json({ error: "Only verified members of that campus can view vouch requests." }, 403);
  }
  const db = getDb();
  const rows = await db
    .select({
      id: schema.verificationRequests.id,
      campusId: schema.verificationRequests.campusId,
      note: schema.verificationRequests.note,
      approvals: sql<number>`coalesce(array_length(${schema.verificationRequests.vouchApprovals}, 1), 0)::int`,
      createdAt: schema.verificationRequests.createdAt,
    })
    .from(schema.verificationRequests)
    .where(
      and(
        eq(schema.verificationRequests.method, "vouch"),
        eq(schema.verificationRequests.status, "pending"),
        campusId ? eq(schema.verificationRequests.campusId, campusId) : undefined,
      ),
    )
    .orderBy(desc(schema.verificationRequests.createdAt))
    .limit(20);
  return c.json({ requests: rows });
});

authRoute.post(
  "/verification/vouch/approve",
  requireVerified,
  zValidator("json", vouchApproveInputSchema),
  async (c) => {
    const actor = c.get("actor")!;
    const { requestId } = c.req.valid("json");
    const db = getDb();

    const [reqRow] = await db
      .select()
      .from(schema.verificationRequests)
      .where(
        and(
          eq(schema.verificationRequests.id, requestId),
          eq(schema.verificationRequests.method, "vouch"),
          eq(schema.verificationRequests.status, "pending"),
        ),
      )
      .limit(1);

    if (!reqRow) return c.json({ error: "Vouch request not found" }, 404);
    if (reqRow.userId === actor.userId) return c.json({ error: "Cannot vouch for yourself" }, 400);
    if (!assertCampusMember(actor, reqRow.campusId)) {
      return c.json({ error: "Only verified members of that campus can vouch." }, 403);
    }

    const approvals = new Set(reqRow.vouchApprovals);
    approvals.add(actor.userId);
    const updatedList = [...approvals];
    const approved = updatedList.length >= 2;

    await db
      .update(schema.verificationRequests)
      .set({
        vouchApprovals: updatedList,
        status: approved ? "approved" : "pending",
        decidedAt: approved ? new Date() : null,
      })
      .where(eq(schema.verificationRequests.id, reqRow.id));

    if (approved) {
      const restrictedUntil = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
      await db
        .insert(schema.memberships)
        .values({
          id: uuidv7(),
          userId: reqRow.userId,
          campusId: reqRow.campusId,
          method: "vouch",
          kind: "student",
          expiresAt,
          vouchRestrictedUntil: restrictedUntil,
          isPrimary: true,
        })
        .onConflictDoNothing();
    }

    return c.json({ ok: true, approvals: updatedList.length, approved });
  },
);

/** Google Workspace one-tap verification (preserves Rishihood & Workspace colleges) */
authRoute.get("/google/status", (c) => {
  return c.json({
    enabled: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  });
});

const GOOGLE_STATE_COOKIE = "bbhub_google_state";

/**
 * Google sends people back to the web app's `/api/auth/callback/google`, the URL already
 * registered on the OAuth client, and the web app forwards them here with the same query.
 */
function googleRedirectUri() {
  const webBase = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return `${webBase.replace(/\/+$/, "")}/api/auth/callback/google`;
}

authRoute.get("/google/start", (c) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    return c.json({ error: "Google Workspace sign-in is not configured." }, 400);
  }
  // Ties the callback to this browser, so nobody can sign someone else in with their own code.
  const state = generateSessionToken();
  setCookie(c, GOOGLE_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "Lax",
    secure: process.env.NODE_ENV === "production",
    path: "/auth/google",
    maxAge: 10 * 60,
  });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", googleRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email");
  url.searchParams.set("prompt", "select_account");
  url.searchParams.set("state", state);
  return c.redirect(url.toString());
});

authRoute.get("/google/callback", async (c) => {
  const code = c.req.query("code");
  const state = c.req.query("state");
  const expectedState = getCookie(c, GOOGLE_STATE_COOKIE);
  deleteCookie(c, GOOGLE_STATE_COOKIE, { path: "/auth/google" });
  const webBase = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (c.req.query("error") === "access_denied") {
    return c.redirect(`${webBase}/join?error=google_cancelled`);
  }
  if (!code || !clientId || !clientSecret || !state || state !== expectedState) {
    return c.redirect(`${webBase}/join?error=google_failed`);
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: googleRedirectUri(),
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return c.redirect(`${webBase}/join?error=google_token_failed`);

  const tokenData = (await tokenRes.json()) as { id_token?: string };
  const verified = tokenData.id_token ? await verifyGoogleWorkspaceToken(tokenData.id_token) : null;
  if (!verified || isBlockedPersonalOrDisposableDomain(verified.hostedDomain)) {
    return c.redirect(`${webBase}/join?error=college_email_required`);
  }

  const db = getDb();
  const domains = await db
    .select()
    .from(schema.campusDomains)
    .where(eq(schema.campusDomains.status, "active"));
  const matched = domains.find((d) => domainMatchesAllowed(verified.hostedDomain, d.domain));
  if (!matched) {
    return c.redirect(`${webBase}/join?error=unknown_domain`);
  }

  const secrets = getSecrets();
  const emailHmac = computeEmailHmac(verified.email, secrets.emailPepper);

  let [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.emailHmac, emailHmac))
    .limit(1);

  if (!user) {
    const [created] = await db
      .insert(schema.users)
      .values({ id: uuidv7(), emailHmac, role: "user", status: "active", trustLevel: 0, karma: 0 })
      .returning();
    user = created!;
  }
  await rememberSignInEmail(db, user.id, verified.email);

  await db
    .insert(schema.memberships)
    .values({
      id: uuidv7(),
      userId: user.id,
      campusId: matched.campusId,
      method: "google",
      kind: "student",
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      isPrimary: true,
    })
    .onConflictDoNothing();

  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken, secrets.betterAuthSecret);
  await db.insert(schema.sessions).values({
    id: uuidv7(),
    userId: user.id,
    tokenHash,
    ipHash: c.get("ipHash"),
    expiresAt: new Date(Date.now() + RANKING_CONFIG.sessionTtlDays * 24 * 60 * 60 * 1000),
  });

  setCookie(c, SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "Lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: RANKING_CONFIG.sessionTtlDays * 24 * 60 * 60,
  });

  return c.redirect(`${webBase}/home`);
});

// Keep gt import used cleanly
void gt;
