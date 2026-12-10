"use client";

import { useEffect } from "react";

export function RefCapture() {
  useEffect(() => {
    const url = new URL(window.location.href);
    const ref = (url.searchParams.get("ref") || "").trim().toUpperCase().slice(0, 16);
    if (ref) {
      const maxAge = 60 * 86_400;
      document.cookie = `abyss_ref=${encodeURIComponent(ref)}; path=/; max-age=${maxAge}; samesite=lax`;
    }
    for (const key of ["source", "medium", "campaign"]) {
      const value = (url.searchParams.get(`utm_${key}`) || "").slice(0, 80);
      if (value) document.cookie = `abyss_utm_${key}=${encodeURIComponent(value)}; path=/; max-age=${60 * 86_400}; samesite=lax`;
    }
    const plan = url.searchParams.get("plan");
    if (plan) sessionStorage.setItem("abyss_plan", plan.slice(0, 30));
  }, []);
  return null;
}
