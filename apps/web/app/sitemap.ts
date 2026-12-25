import type { MetadataRoute } from "next";

import { source } from "@/lib/docs/source";
import { production, siteOrigin } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  if (!production) {
    return [];
  }

  const paths = [
    "/",
    "/privacy-policy",
    ...source.getPages().map((page) => page.url),
  ];

  return paths.map((path) => ({ url: new URL(path, siteOrigin).href }));
}
