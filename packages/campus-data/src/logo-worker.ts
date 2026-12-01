import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { buildLogoKey } from "@bbhub/media";
import sharp from "sharp";

export type NormalizedLogoOutput = {
  sha8: string;
  key256: string;
  key64: string;
  buf256: Buffer;
  buf64: Buffer;
};

/**
 * Normalizes an image/SVG buffer once: trims whitespace, pads square, outputs 256px and 64px WebP.
 */
export async function normalizeCampusLogoBuffer(
  campusId: string,
  inputBuffer: Buffer,
): Promise<NormalizedLogoOutput> {
  const sha8 = createHash("sha256").update(campusId).update(inputBuffer).digest("hex").slice(0, 8);

  const base = sharp(inputBuffer)
    .trim()
    .flatten({ background: { r: 255, g: 255, b: 255, alpha: 0 } });

  const [buf256, buf64] = await Promise.all([
    base
      .clone()
      .resize(256, 256, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 86 })
      .toBuffer(),
    base
      .clone()
      .resize(64, 64, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 84 })
      .toBuffer(),
  ]);

  return {
    sha8,
    key256: buildLogoKey(campusId, sha8, 256),
    key64: buildLogoKey(campusId, sha8, 64),
    buf256,
    buf64,
  };
}

/**
 * Archives raw dataset bytes to `.local-datasets/datasets/{source}/{date}/{filename}` (or R2 in prod)
 * so every monthly import can be replayed deterministically.
 */
export async function archiveRawDatasetLocal(
  source: string,
  filename: string,
  content: string | Buffer,
  date = new Date().toISOString().slice(0, 10),
): Promise<string> {
  const rel = join("datasets", source, date, filename);
  const full = join(process.cwd(), ".local-datasets", rel);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, content);
  return rel;
}
