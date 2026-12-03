import type { MetadataRoute } from "next";
import { apiFetch } from "@/lib/api";

export const dynamic = "force-dynamic";

const CHUNK_SIZE = 10_000;

export async function generateSitemaps() {
  try {
    const data = await apiFetch<{ total: number }>("/campuses/sitemap?offset=0&limit=1");
    const count = Math.max(1, Math.ceil((data.total || 1) / CHUNK_SIZE));
    return Array.from({ length: count }, (_, id) => ({ id }));
  } catch {
    return [{ id: 0 }];
  }
}

export default async function sitemap(props: {
  id: Promise<number | string>;
}): Promise<MetadataRoute.Sitemap> {
  const resolvedId = Number(await props.id) || 0;
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://bbhub.app";
  const entries: MetadataRoute.Sitemap =
    resolvedId === 0
      ? [
          { url: `${baseUrl}/`, changeFrequency: "weekly", priority: 1.0 },
          { url: `${baseUrl}/home`, changeFrequency: "hourly", priority: 0.9 },
          { url: `${baseUrl}/search`, changeFrequency: "daily", priority: 0.8 },
          { url: `${baseUrl}/in`, changeFrequency: "hourly", priority: 0.9 },
          ...["about", "guidelines", "privacy", "terms", "contact"].map((p) => ({
            url: `${baseUrl}/${p}`,
            changeFrequency: "monthly" as const,
            priority: 0.4,
          })),
        ]
      : [];

  try {
    const offset = resolvedId * CHUNK_SIZE;
    const { campuses } = await apiFetch<{
      campuses: { slug: string; status: string; updatedAt: string }[];
    }>(`/campuses/sitemap?offset=${offset}&limit=${CHUNK_SIZE}`);
    for (const c of campuses) {
      entries.push({
        url: `${baseUrl}/c/${c.slug}`,
        lastModified: c.updatedAt,
        changeFrequency: c.status === "live" ? "hourly" : "daily",
        priority: c.status === "live" ? 0.9 : 0.6,
      });
      entries.push({
        url: `${baseUrl}/c/${c.slug}/m/qna`,
        lastModified: c.updatedAt,
        changeFrequency: "daily",
        priority: 0.8,
      });
    }
  } catch {
    // Fallback gracefully
  }

  return entries;
}
