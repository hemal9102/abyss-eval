import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = BRAND.url.replace(/\/$/, "");
  const now = new Date();
  return [
    { url: base, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/ru`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${base}/pricing`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${base}/partners`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${base}/partners/toolkit`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/vs/chatgpt`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/vs/claude`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/vs/perplexity`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/legal/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.4 },
    { url: `${base}/legal/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.4 },
    { url: `${base}/legal/refund`, lastModified: now, changeFrequency: "yearly", priority: 0.4 },
    { url: `${base}/legal/partners`, lastModified: now, changeFrequency: "yearly", priority: 0.4 },
  ];
}
