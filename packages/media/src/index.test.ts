import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildDatasetArchiveKey,
  buildLogoKey,
  buildMediaKeyBase,
  buildMediaVariantKey,
  buildPublicMediaUrl,
  buildTempUploadKey,
  buildVerificationEvidenceKey,
  compressImageInWorker,
  decodeThumbHashDataUrl,
  encodeThumbHashBase64,
  signR2PresignedPut,
  uploadBlobWithRetry,
} from "./index.js";

describe("@bbhub/media", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("builds leak-free R2 keys without user IDs or campus slugs", () => {
    const tmp = buildTempUploadKey("01937f54-0000-7000-8000-000000000001");
    expect(tmp).toBe("tmp/01937f54-0000-7000-8000-000000000001.webp");

    const base = buildMediaKeyBase(
      "01937f54-0000-7000-8000-000000000002",
      new Date("2026-12-02T00:00:00Z"),
    );
    expect(base).toBe("m/2026/12/01937f54-0000-7000-8000-000000000002");
    expect(buildMediaVariantKey(base, "1080")).toBe(`${base}/1080.webp`);
    expect(buildMediaVariantKey(base, "480")).toBe(`${base}/480.webp`);
    expect(buildLogoKey("campus-1", "abcd1234", 256)).toBe("logos/campus-1/abcd1234-256.webp");
    expect(buildVerificationEvidenceKey("req-1")).toBe("verify/req-1.webp");
    expect(buildDatasetArchiveKey("openalex", "2026-12-02", "dump.json")).toBe(
      "datasets/openalex/2026-12-02/dump.json",
    );
    expect(buildPublicMediaUrl("https://media.bbhub.app/", "/m/2026/12/id/1080.webp")).toBe(
      "https://media.bbhub.app/m/2026/12/id/1080.webp",
    );
  });

  it("signs R2 presigned PUT URLs with content-type and content-length headers", async () => {
    const signed = await signR2PresignedPut({
      endpoint: "https://example.r2.cloudflarestorage.com",
      accessKeyId: "test-access",
      secretAccessKey: "test-secret",
      bucket: "bbhub-media",
      key: "tmp/upload-1.webp",
      contentType: "image/webp",
      contentLength: 204800,
    });
    expect(signed.url).toContain("X-Amz-Signature=");
    expect(signed.url).toContain("X-Amz-SignedHeaders=");
  });

  it("encodes and decodes ThumbHash placeholders and handles invalid input", () => {
    const rgba = new Uint8Array(4 * 4 * 4).fill(200);
    const b64 = encodeThumbHashBase64(4, 4, rgba);
    const dataUrl = decodeThumbHashDataUrl(b64);
    expect(dataUrl.startsWith("data:image/png;base64,")).toBe(true);
    expect(decodeThumbHashDataUrl("not-valid-base64!!!")).toBe("");
  });

  it("retries PUT uploads on transient HTTP failure and aborts cleanly", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("err", { status: 500 }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const progress: number[] = [];
    await uploadBlobWithRetry({
      url: "https://media.bbhub.app/upload",
      blob: new Blob(["abc"], { type: "image/webp" }),
      onProgress: (p) => progress.push(p),
      maxRetries: 2,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(progress).toEqual([100]);

    const controller = new AbortController();
    controller.abort();
    await expect(
      uploadBlobWithRetry({
        url: "https://media.bbhub.app/upload",
        blob: new Blob(["abc"]),
        signal: controller.signal,
      }),
    ).rejects.toThrow("Upload aborted");
  });

  it("handles mocked Web Worker image compression", async () => {
    const outBlob = new Blob(["webp"], { type: "image/webp" });
    class MockWorker {
      onmessage: ((e: MessageEvent) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      postMessage() {
        const rgba = new Uint8Array(4 * 4 * 4).fill(180);
        this.onmessage?.({
          data: {
            ok: true,
            blob: outBlob,
            width: 800,
            height: 600,
            tw: 4,
            th: 4,
            rgba: rgba.buffer,
          },
        } as MessageEvent);
      }
      terminate() {}
    }
    vi.stubGlobal("Worker", MockWorker);
    vi.stubGlobal("OffscreenCanvas", class {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-worker");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    const compressed = await compressImageInWorker(new File(["raw"], "photo.png"));
    expect(compressed.width).toBe(800);
    expect(compressed.height).toBe(600);
    expect(compressed.blob).toBe(outBlob);
    expect(compressed.thumbhash.length).toBeGreaterThan(4);
  });
});
