import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
import { ensureShareTables } from "@/lib/db-bootstrap";

const SITE_URL = "https://earth-commons-ruby.vercel.app";

// The sitemap includes approved share artifacts, which change at runtime, so
// it must be evaluated per request instead of prerendered at build time.
export const dynamic = "force-dynamic";

/**
 * Expanded sitemap (V3 Phase 8): the app, the public routes, and every
 * approved share artifact URL. The DB query is best-effort: if the database
 * is unreachable at request time the static entries still ship, because a
 * sitemap must never fail the crawl.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${SITE_URL}/gallery`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/help`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/pricing`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/donor`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.6,
    },
  ];

  try {
    await ensureShareTables();
    const approved = await db.shareArtifact.findMany({
      where: { approved: true },
      orderBy: { updatedAt: "desc" },
      take: 500,
      select: { token: true, updatedAt: true },
    });
    return [
      ...staticEntries,
      ...approved.map((a) => ({
        url: `${SITE_URL}/s/${a.token}`,
        lastModified: a.updatedAt,
        changeFrequency: "monthly" as const,
        priority: 0.6,
      })),
    ];
  } catch {
    return staticEntries;
  }
}
