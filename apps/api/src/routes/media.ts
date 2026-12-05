import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getTrustConfig } from "@bbhub/config";
import { requestUploadSlotsInputSchema } from "@bbhub/contracts";
import { getDb, schema, uuidv7 } from "@bbhub/db";
import {
  buildMediaKeyBase,
  buildMediaVariantKey,
  buildTempUploadKey,
  buildVerificationEvidenceKey,
  signR2PresignedPut,
} from "@bbhub/media";
import { zValidator } from "@hono/zod-validator";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { type ApiEnv, requireVerified } from "../lib/middleware.js";
import { getHotStore } from "../lib/store.js";

export const mediaRoute = new Hono<ApiEnv>();

const LOCAL_UPLOAD_ROOT = join(process.cwd(), ".local-uploads");

// Photo uploads are turned off across the site. Registered first, so it answers before the
// upload handlers below; serving existing public files still works.
mediaRoute.on(
  ["POST", "PUT"],
  ["/uploads", "/local-put/*", "/verify-upload", "/local-verify-put/*"],
  (c) => c.json({ error: "Photo uploads are turned off." }, 410),
);

/** Step 3 of posting pipeline: issue signed PUT URLs (R2 in prod, local PUT in dev) */
mediaRoute.post(
  "/uploads",
  requireVerified,
  zValidator("json", requestUploadSlotsInputSchema),
  async (c) => {
    const actor = c.get("actor")!;
    const { files } = c.req.valid("json");
    const trust = getTrustConfig(actor.trustLevel);
    const store = getHotStore();

    if (trust.imagesAllowedAfterHours > 0) {
      const ageHours = (Date.now() - actor.createdAt.getTime()) / (1000 * 60 * 60);
      if (ageHours < trust.imagesAllowedAfterHours) {
        return c.json({ error: "New accounts can upload images after 24 hours." }, 403);
      }
    }

    const imgCount = await store.incrWindow(`rl:images:${actor.userId}`, 86400);
    if (imgCount + files.length - 1 > trust.imagesPerDay) {
      return c.json({ error: "Daily image upload limit reached." }, 429);
    }

    const r2Endpoint = process.env.R2_ENDPOINT;
    const r2Access = process.env.R2_ACCESS_KEY_ID;
    const r2Secret = process.env.R2_SECRET_ACCESS_KEY;
    const r2Bucket = process.env.R2_PUBLIC_BUCKET ?? "bbhub-media";
    const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

    const slots = await Promise.all(
      files.map(async (f) => {
        const uploadId = uuidv7();
        const key = buildTempUploadKey(uploadId);

        if (r2Endpoint && r2Access && r2Secret) {
          const signed = await signR2PresignedPut({
            endpoint: r2Endpoint,
            accessKeyId: r2Access,
            secretAccessKey: r2Secret,
            bucket: r2Bucket,
            key,
            contentType: f.contentType,
            contentLength: f.bytes,
          });
          return {
            uploadId,
            key,
            putUrl: signed.url,
            expiresAt: signed.expiresAt,
          };
        }

        return {
          uploadId,
          key,
          putUrl: `${apiBase}/media/local-put/${uploadId}`,
          expiresAt: new Date(Date.now() + 600 * 1000).toISOString(),
        };
      }),
    );

    return c.json({ slots });
  },
);

/** Local dev PUT upload endpoint storing temp + 480/1080 variants in .local-uploads/ */
mediaRoute.put("/local-put/:uploadId", async (c) => {
  const uploadId = c.req.param("uploadId");
  if (!/^[0-9a-f-]{36}$/i.test(uploadId)) {
    return c.json({ error: "Invalid uploadId" }, 400);
  }

  const bytes = new Uint8Array(await c.req.arrayBuffer());
  const now = new Date();
  const keyBase = buildMediaKeyBase(uploadId, now);
  const dir = join(LOCAL_UPLOAD_ROOT, keyBase);
  await mkdir(dir, { recursive: true });
  await Promise.all([
    writeFile(join(LOCAL_UPLOAD_ROOT, buildMediaVariantKey(keyBase, "1080")), bytes),
    writeFile(join(LOCAL_UPLOAD_ROOT, buildMediaVariantKey(keyBase, "480")), bytes),
  ]);

  return c.json({ ok: true, uploadId });
});

/** Private ID-card upload slot (stored in bbhub-private verify/{requestId}.webp, deleted on decision) */
mediaRoute.post("/verify-upload", async (c) => {
  const requestId = uuidv7();
  const key = buildVerificationEvidenceKey(requestId);
  const r2Endpoint = process.env.R2_ENDPOINT;
  const r2Access = process.env.R2_ACCESS_KEY_ID;
  const r2Secret = process.env.R2_SECRET_ACCESS_KEY;
  const privateBucket = process.env.R2_PRIVATE_BUCKET ?? "bbhub-private";
  const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

  if (r2Endpoint && r2Access && r2Secret) {
    const signed = await signR2PresignedPut({
      endpoint: r2Endpoint,
      accessKeyId: r2Access,
      secretAccessKey: r2Secret,
      bucket: privateBucket,
      key,
      contentType: "image/webp",
      contentLength: 2 * 1024 * 1024,
    });
    return c.json({ requestId, key, putUrl: signed.url });
  }

  return c.json({
    requestId,
    key,
    putUrl: `${apiBase}/media/local-verify-put/${requestId}`,
  });
});

mediaRoute.put("/local-verify-put/:requestId", async (c) => {
  const requestId = c.req.param("requestId");
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) return c.json({ error: "Invalid id" }, 400);
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  const dir = join(LOCAL_UPLOAD_ROOT, "private");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${requestId}.webp`), bytes);
  return c.json({ ok: true, key: buildVerificationEvidenceKey(requestId) });
});

/** Deterministic SVG monogram endpoint for campuses without custom R2 logos yet */
mediaRoute.get("/public/monogram/:campusFile", async (c) => {
  const file = c.req.param("campusFile");
  const campusId = file.replace(/\.svg$/i, "");
  const db = getDb();
  const [campus] = await db
    .select({ name: schema.campuses.name, shortName: schema.campuses.shortName })
    .from(schema.campuses)
    .where(eq(schema.campuses.id, campusId))
    .limit(1);

  const label =
    (campus?.shortName || campus?.name || "BB")
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "BB";

  const colors = ["#E8262B", "#18181B", "#1D4ED8", "#047857", "#7C3AED", "#B45309"];
  let hash = 0;
  for (let i = 0; i < campusId.length; i++) hash = (hash * 31 + campusId.charCodeAt(i)) >>> 0;
  const bg = colors[hash % colors.length] ?? "#E8262B";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
    <rect width="128" height="128" rx="24" fill="${bg}"/>
    <text x="64" y="74" text-anchor="middle" font-family="ui-monospace, monospace" font-weight="700" font-size="44" fill="#FFFFFF">${label}</text>
  </svg>`;

  c.header("Content-Type", "image/svg+xml");
  c.header("Cache-Control", "public, max-age=86400");
  return c.body(svg);
});

/** Serve local dev media files */
mediaRoute.get("/public/*", async (c) => {
  const relPath = c.req.path.replace(/^\/media\/public\//, "");
  if (relPath.includes("..")) return c.text("Forbidden", 403);
  try {
    const filePath = join(LOCAL_UPLOAD_ROOT, relPath);
    const data = await readFile(filePath);
    c.header("Content-Type", "image/webp");
    c.header("Cache-Control", "public, max-age=31536000, immutable");
    c.header("X-Content-Type-Options", "nosniff");
    return c.body(data);
  } catch {
    return c.text("Not found", 404);
  }
});
