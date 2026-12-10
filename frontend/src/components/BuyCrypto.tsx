"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { usd } from "@shared/money";

const NETWORKS = [
  ["usdt_trc20", "USDT · TRC-20"],
  ["btc", "Bitcoin"],
  ["eth", "Ethereum"],
  ["ton", "TON"],
] as const;

export function BuyCrypto({
  offerId,
  authed,
  priceKop,
  fx = 80,
  className = "btn btn-primary btn-sm",
  lang = "en",
  currency,
}: {
  offerId: string;
  authed: boolean;
  priceKop: number;
  fx?: number;
  className?: string;
  lang?: "ru" | "en";
  currency?: "usd" | "eur" | "rub";
}) {
  const en = lang === "en";
  const [open, setOpen] = useState(false);
  const [network, setNetwork] = useState("usdt_trc20");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  async function go() {
    if (!authed) {
      router.push(`/register?plan=${encodeURIComponent(offerId)}${en ? "&lang=en" : ""}`);
      return;
    }
    if (!open) {
      setOpen(true);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offerId, provider: "crypto", network, currency }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || (en ? "Could not create invoice" : "Не удалось создать счёт"));
      if (data.paymentUrl) {
        window.location.href = data.paymentUrl;
        return;
      }
      router.push(`/app/billing?invoice=${encodeURIComponent(data.id)}#pay`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка");
      setLoading(false);
    }
  }

  return (
    <span className="stack" style={{ gap: 7, width: "100%" }}>
      <button type="button" className={className} onClick={go} disabled={loading}>
        {loading ? (en ? "Creating invoice…" : "Создаю счёт…") : open ? (en ? `Pay ${usd(priceKop)} in crypto` : `Оплатить ${usd(priceKop)} в крипте`) : en ? "Pay with crypto" : "Оплатить криптой"}
      </button>
      {open && (
        <span className="network-select">
          {NETWORKS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`network-chip ${network === id ? "on" : ""}`}
              onClick={() => setNetwork(id)}
            >
              {label}
            </button>
          ))}
        </span>
      )}
      {error && <span className="tiny danger">{error}</span>}
    </span>
  );
}
