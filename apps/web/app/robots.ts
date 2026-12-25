import type { MetadataRoute } from "next";

import { production, siteOrigin } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  if (!production) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/settings", "/oauth/"],
    },
    sitemap: new URL("/sitemap.xml", siteOrigin).href,
  };
}
