import { AwsClient } from "aws4fetch";
import { rgbaToThumbHash, thumbHashToDataURL } from "thumbhash";

export type MediaVariant = "1080" | "480";

/**
 * Keys never contain campus slugs or user IDs so slugs can change and authorship never leaks.
 */
export function buildTempUploadKey(uploadId: string): string {
  return `tmp/${uploadId}.webp`;
}

export function buildMediaKeyBase(mediaId: string, now = new Date()): string {
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `m/${yyyy}/${mm}/${mediaId}`;
}

export function buildMediaVariantKey(keyBase: string, variant: MediaVariant): string {
  return `${keyBase}/${variant}.webp`;
}

export function buildLogoKey(campusId: string, sha8: string, size: 256 | 64): string {
  return `logos/${campusId}/${sha8}-${size}.webp`;
}

export function buildVerificationEvidenceKey(requestId: string): string {
  return `verify/${requestId}.webp`;
}

export function buildDatasetArchiveKey(source: string, date: string, filename: string): string {
  return `datasets/${source}/${date}/${filename}`;
}

export function buildPublicMediaUrl(baseMediaUrl: string, key: string): string {
  return `${baseMediaUrl.replace(/\/+$/, "")}/${key.replace(/^\/+/, "")}`;
}

export type SignR2PutOptions = {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  key: string;
  contentType: string;
  contentLength: number;
  expiresInSec?: number;
};

/**
 * Signs a 10-minute R2 presigned PUT URL with Content-Type and Content-Length bound into the signature,
 * so the client cannot swap in a larger or different file type.
 */
export async function signR2PresignedPut(options: SignR2PutOptions): Promise<{
  url: string;
  expiresAt: string;
}> {
  const {
    endpoint,
    accessKeyId,
    secretAccessKey,
    bucket,
    key,
    contentType,
    contentLength,
    expiresInSec = 600,
  } = options;

  const client = new AwsClient({
    accessKeyId,
    secretAccessKey,
    service: "s3",
    region: "auto",
  });

  const target = new URL(`${endpoint.replace(/\/+$/, "")}/${bucket}/${key}`);
  target.searchParams.set("X-Amz-Expires", String(expiresInSec));

  const signed = await client.sign(target.toString(), {
    method: "PUT",
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(contentLength),
    },
    aws: {
      signQuery: true,
    },
  });

  return {
    url: signed.url,
    expiresAt: new Date(Date.now() + expiresInSec * 1000).toISOString(),
  };
}

export function encodeThumbHashBase64(width: number, height: number, rgba: Uint8Array): string {
  const hash = rgbaToThumbHash(width, height, rgba);
  return btoa(String.fromCharCode(...hash));
}

export function decodeThumbHashDataUrl(base64: string): string {
  try {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return thumbHashToDataURL(bytes);
  } catch {
    return "";
  }
}

export type CompressedImageResult = {
  blob: Blob;
  width: number;
  height: number;
  bytes: number;
  thumbhash: string;
};

/**
 * Browser-only client compression:
 * - Decodes with EXIF orientation respected
 * - Resizes to max 1600px on long edge using OffscreenCanvas (strips all EXIF/GPS)
 * - Encodes WebP at quality 0.8 and computes a ~25-byte ThumbHash placeholder
 */
export async function compressImageForUpload(
  file: Blob,
  maxLongEdge = 1600,
  quality = 0.8,
): Promise<CompressedImageResult> {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined") {
    throw new Error("compressImageForUpload requires a browser environment with OffscreenCanvas.");
  }

  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, maxLongEdge / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await canvas.convertToBlob({ type: "image/webp", quality });

    // Generate tiny <= 100x100 thumbnail for ThumbHash
    const thumbScale = Math.min(1, 64 / Math.max(width, height));
    const tw = Math.max(1, Math.round(width * thumbScale));
    const th = Math.max(1, Math.round(height * thumbScale));
    const thumbCanvas = new OffscreenCanvas(tw, th);
    const tCtx = thumbCanvas.getContext("2d");
    if (!tCtx) throw new Error("Thumb 2D context unavailable");
    tCtx.drawImage(canvas, 0, 0, tw, th);
    const rgba = tCtx.getImageData(0, 0, tw, th).data;
    const thumbhash = encodeThumbHashBase64(tw, th, new Uint8Array(rgba.buffer));

    return {
      blob,
      width,
      height,
      bytes: blob.size,
      thumbhash,
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Runs image decoding (`createImageBitmap` + `imageOrientation: 'from-image'`) and
 * WebP encoding inside a dedicated browser Web Worker so the main thread never stutters.
 * Falls back to `compressImageForUpload` if Worker/Blob URL is unavailable.
 */
export async function compressImageInWorker(
  file: Blob,
  maxLongEdge = 1600,
  quality = 0.8,
): Promise<CompressedImageResult> {
  if (typeof Worker === "undefined" || typeof URL === "undefined" || !URL.createObjectURL) {
    return compressImageForUpload(file, maxLongEdge, quality);
  }

  const workerCode = `
    self.onmessage = async (e) => {
      const { file, maxLongEdge, quality } = e.data;
      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        const scale = Math.min(1, maxLongEdge / Math.max(bitmap.width, bitmap.height));
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(bitmap, 0, 0, width, height);
        const blob = await canvas.convertToBlob({ type: "image/webp", quality });

        const tScale = Math.min(1, 64 / Math.max(width, height));
        const tw = Math.max(1, Math.round(width * tScale));
        const th = Math.max(1, Math.round(height * tScale));
        const tCanvas = new OffscreenCanvas(tw, th);
        const tCtx = tCanvas.getContext("2d");
        tCtx.drawImage(canvas, 0, 0, tw, th);
        const rgba = tCtx.getImageData(0, 0, tw, th).data;
        bitmap.close();
        self.postMessage({ ok: true, blob, width, height, tw, th, rgba: rgba.buffer }, [rgba.buffer]);
      } catch (err) {
        self.postMessage({ ok: false, error: String(err) });
      }
    };
  `;

  const workerUrl = URL.createObjectURL(new Blob([workerCode], { type: "application/javascript" }));
  const worker = new Worker(workerUrl);

  try {
    const result = await new Promise<{
      blob: Blob;
      width: number;
      height: number;
      tw: number;
      th: number;
      rgba: ArrayBuffer;
    }>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent) => {
        const data = e.data as {
          ok: boolean;
          blob?: Blob;
          width?: number;
          height?: number;
          tw?: number;
          th?: number;
          rgba?: ArrayBuffer;
          error?: string;
        };
        if (data.ok && data.blob && data.rgba && data.width && data.height && data.tw && data.th) {
          resolve({
            blob: data.blob,
            width: data.width,
            height: data.height,
            tw: data.tw,
            th: data.th,
            rgba: data.rgba,
          });
        } else {
          reject(new Error(data.error ?? "Worker compression failed"));
        }
      };
      worker.onerror = (err) => reject(err);
      worker.postMessage({ file, maxLongEdge, quality });
    });

    return {
      blob: result.blob,
      width: result.width,
      height: result.height,
      bytes: result.blob.size,
      thumbhash: encodeThumbHashBase64(result.tw, result.th, new Uint8Array(result.rgba)),
    };
  } catch {
    return compressImageForUpload(file, maxLongEdge, quality);
  } finally {
    worker.terminate();
    URL.revokeObjectURL(workerUrl);
  }
}

/**
 * Uploads a compressed WebP blob to a presigned R2 PUT URL with progress reporting,
 * up to 2 automatic retries, and cancellation via AbortSignal.
 */
export async function uploadBlobWithRetry(opts: {
  url: string;
  blob: Blob;
  contentType?: string;
  signal?: AbortSignal;
  onProgress?: (pct: number) => void;
  maxRetries?: number;
}): Promise<void> {
  const { url, blob, contentType = "image/webp", signal, onProgress, maxRetries = 2 } = opts;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) throw new DOMException("Upload aborted", "AbortError");
    try {
      if (typeof XMLHttpRequest !== "undefined") {
        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("PUT", url);
          xhr.setRequestHeader("Content-Type", contentType);
          const onAbort = () => xhr.abort();
          signal?.addEventListener("abort", onAbort, { once: true });
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable && onProgress) {
              onProgress(Math.round((ev.loaded / ev.total) * 100));
            }
          };
          xhr.onload = () => {
            signal?.removeEventListener("abort", onAbort);
            if (xhr.status >= 200 && xhr.status < 300) {
              onProgress?.(100);
              resolve();
            } else {
              reject(new Error(`Upload failed (${xhr.status})`));
            }
          };
          xhr.onerror = () => {
            signal?.removeEventListener("abort", onAbort);
            reject(new Error("Network upload error"));
          };
          xhr.onabort = () => {
            signal?.removeEventListener("abort", onAbort);
            reject(new DOMException("Upload aborted", "AbortError"));
          };
          xhr.send(blob);
        });
        return;
      }

      const res = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: blob,
        signal,
      });
      if (!res.ok) throw new Error(`Upload failed (${res.status})`);
      onProgress?.(100);
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Upload failed after retries");
}
