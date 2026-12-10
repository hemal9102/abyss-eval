"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function RedeemForm() {
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setMsg("");
    try {
      const res = await fetch("/api/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not redeem");
      setMsg(`Activated: ${data.credits} credits for ${data.days} days.`);
      setCode("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 8 }}>
      <div className="ref-link">
        <input
          className="input mono"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="PROMO CODE"
          maxLength={24}
        />
        <button type="submit" className="btn btn-outline" disabled={loading || !code}>
          {loading ? "…" : "Activate"}
        </button>
      </div>
      {msg && <span className="tiny lime">{msg}</span>}
      {error && <span className="tiny danger">{error}</span>}
    </form>
  );
}
