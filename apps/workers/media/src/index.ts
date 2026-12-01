import { getDb, schema } from "@bbhub/db";
import { buildMediaKeyBase, buildMediaVariantKey, buildTempUploadKey } from "@bbhub/media";
import { moderateContent } from "@bbhub/moderation";
import { eq } from "drizzle-orm";

export type MediaJobPayload = {
  postId: string;
  mediaId: string;
  uploadId: string;
};

type ImagesTransformPipeline = {
  transform(opts: { width: number; fit: "scale-down" }): ImagesTransformPipeline;
  output(opts: { format: "image/webp"; quality: number }): Promise<{ response(): Response }>;
};

type CloudflareImagesBinding = {
  info(stream: ReadableStream): Promise<{ width: number; height: number; format: string }>;
  input(stream: ReadableStream): ImagesTransformPipeline;
};

export type MediaWorkerEnv = {
  MEDIA_BUCKET: R2Bucket;
  IMAGES?: CloudflareImagesBinding;
  DATABASE_URL?: string;
  HYPERDRIVE?: { connectionString: string };
  OPENAI_API_KEY?: string;
  MEDIA_CDN_BASE?: string;
};

export async function processMediaJob(
  job: MediaJobPayload,
  env: MediaWorkerEnv,
): Promise<{
  status: "ready" | "flagged";
}> {
  const dbUrl = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;
  const db = getDb(dbUrl);
  const tmpKey = buildTempUploadKey(job.uploadId);
  const obj = await env.MEDIA_BUCKET.get(tmpKey);
  if (!obj) {
    throw new Error(`Missing temp object at ${tmpKey}`);
  }

  const keyBase = buildMediaKeyBase(job.mediaId);
  const key1080 = buildMediaVariantKey(keyBase, "1080");
  const key480 = buildMediaVariantKey(keyBase, "480");

  if (env.IMAGES) {
    const info = await env.IMAGES.info(obj.body);
    if (
      !info.format.includes("webp") &&
      !info.format.includes("jpeg") &&
      !info.format.includes("png")
    ) {
      throw new Error(`Unsupported image format: ${info.format}`);
    }

    const fresh1080 = await env.MEDIA_BUCKET.get(tmpKey);
    const fresh480 = await env.MEDIA_BUCKET.get(tmpKey);
    if (!fresh1080 || !fresh480) throw new Error("Temp object disappeared mid-transform");

    const out1080 = await env.IMAGES.input(fresh1080.body)
      .transform({ width: 1080, fit: "scale-down" })
      .output({ format: "image/webp", quality: 82 });
    const out480 = await env.IMAGES.input(fresh480.body)
      .transform({ width: 480, fit: "scale-down" })
      .output({ format: "image/webp", quality: 80 });

    await Promise.all([
      env.MEDIA_BUCKET.put(key1080, out1080.response().body, {
        httpMetadata: {
          contentType: "image/webp",
          cacheControl: "public, max-age=31536000, immutable",
        },
      }),
      env.MEDIA_BUCKET.put(key480, out480.response().body, {
        httpMetadata: {
          contentType: "image/webp",
          cacheControl: "public, max-age=31536000, immutable",
        },
      }),
    ]);
  } else {
    const buf = await obj.arrayBuffer();
    await Promise.all([
      env.MEDIA_BUCKET.put(key1080, buf, {
        httpMetadata: {
          contentType: "image/webp",
          cacheControl: "public, max-age=31536000, immutable",
        },
      }),
      env.MEDIA_BUCKET.put(key480, buf, {
        httpMetadata: {
          contentType: "image/webp",
          cacheControl: "public, max-age=31536000, immutable",
        },
      }),
    ]);
  }

  const cdnBase = env.MEDIA_CDN_BASE ?? "https://media.bbhub.app";
  const mod = await moderateContent({
    text: "",
    imageUrls: [`${cdnBase}/${key480}`],
    openAiApiKey: env.OPENAI_API_KEY,
  });

  const mediaStatus = mod.action === "hold" ? "flagged" : "ready";
  await db
    .update(schema.postMedia)
    .set({ status: mediaStatus, keyBase })
    .where(eq(schema.postMedia.id, job.mediaId));

  await db
    .update(schema.posts)
    .set({ status: mediaStatus === "ready" ? "visible" : "held" })
    .where(eq(schema.posts.id, job.postId));

  await env.MEDIA_BUCKET.delete(tmpKey);
  return { status: mediaStatus };
}

export default {
  async queue(batch: MessageBatch<MediaJobPayload>, env: MediaWorkerEnv) {
    for (const msg of batch.messages) {
      try {
        await processMediaJob(msg.body, env);
        msg.ack();
      } catch (err) {
        console.error("[worker-media] job failed", err);
        msg.retry();
      }
    }
  },
};
