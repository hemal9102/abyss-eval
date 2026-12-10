import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/app", "/admin", "/api/", "/auth/", "/s/"],
      },
    ],
    sitemap: `${BRAND.url.replace(/\/$/, "")}/sitemap.xml`,
  };
}
