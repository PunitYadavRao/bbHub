import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://bbhub.app";
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/c/", "/in", "/search", "/grievance"],
        disallow: ["/join", "/api/"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
