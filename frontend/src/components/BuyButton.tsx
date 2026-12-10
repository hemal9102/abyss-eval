"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function BuyButton({
  offerId,
  authed,
  className = "btn btn-primary btn-block",
  children,
  provider = "crypto",
  currency,
}: {
  offerId: string;
  authed: boolean;
  className?: string;
  children: React.ReactNode;
  provider?: "crypto" | "stripe" | "card" | "sbp";
  currency?: "usd" | "eur" | "rub";
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  async function go() {
    if (!authed) {
      sessionStorage.setItem("abyss_plan", offerId);
      router.push(`/register?plan=${encodeURIComponent(offerId)}`);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offerId, provider, currency }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create the invoice");
      if (data.paymentUrl) {
        window.location.href = data.paymentUrl;
        return;
      }
      if (data.warning) setError(data.warning);
      router.push(`/app/billing?invoice=${encodeURIComponent(data.id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setLoading(false);
    }
  }

  return (
    <span className="stack" style={{ gap: 6 }}>
      <button type="button" className={className} onClick={go} disabled={loading}>
        {loading ? "Creating invoice…" : children}
      </button>
      {error && <span className="tiny danger">{error}</span>}
    </span>
  );
}
