"use client";

import { useMemo, useState } from "react";
import { usd } from "@shared/money";

const PLANS = [
  { id: "shadow", name: "Shadow", price: 900 },
  { id: "abyss", name: "Abyss", price: 1900 },
  { id: "team", name: "Syndicate", price: 7900 },
];

export function PartnerCalculator() {
  const [friends, setFriends] = useState(10);
  const [planId, setPlanId] = useState("shadow");
  const [months, setMonths] = useState(3);
  const [secondLine, setSecondLine] = useState(2);
  const plan = PLANS.find((p) => p.id === planId) || PLANS[0];

  const result = useMemo(() => {
    const firstMonth = friends * plan.price * 0.05;
    const recurring = friends * plan.price * 0.05 * Math.max(0, months - 1);
    const secondPeople = friends * secondLine;
    const secondLineTotal = secondPeople * plan.price * 0.05 * months;
    return {
      firstMonth,
      recurring,
      secondPeople,
      secondLineTotal,
      total: firstMonth + recurring + secondLineTotal,
    };
  }, [friends, plan.price, secondLine, months]);

  return (
    <div className="card">
      <span className="eyebrow">calculator</span>
      <h2 className="h3">Build your network</h2>
      <p className="small muted mt-8">5% of every payment, with no time limits.</p>
      <div className="grid-2 mt-16">
        <label className="field">
          <span>Level-one friends: {friends}</span>
          <input
            type="range"
            min={1}
            max={100}
            value={friends}
            onChange={(e) => setFriends(Number(e.target.value))}
            style={{ accentColor: "#c8ff3d" }}
          />
        </label>
        <label className="field">
          <span>Their friends per person: {secondLine}</span>
          <input
            type="range"
            min={0}
            max={10}
            value={secondLine}
            onChange={(e) => setSecondLine(Number(e.target.value))}
            style={{ accentColor: "#c8ff3d" }}
          />
        </label>
        <label className="field">
          <span>Average plan</span>
          <select className="select" value={planId} onChange={(e) => setPlanId(e.target.value)}>
            {PLANS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {usd(p.price)}/mo
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Months they stay: {months}</span>
          <input
            type="range"
            min={1}
            max={12}
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
            style={{ accentColor: "#c8ff3d" }}
          />
        </label>
      </div>
      <div className="grid-3 mt-24">
        <div className="stat" style={{ borderColor: "rgba(200,255,61,.35)" }}>
          <div className="stat-label">First month</div>
          <div className="stat-value lime">{usd(result.firstMonth)}</div>
          <div className="stat-note">5% always</div>
        </div>
        <div className="stat">
          <div className="stat-label">Renewals</div>
          <div className="stat-value">{usd(result.recurring)}</div>
          <div className="stat-note">5% always</div>
        </div>
        <div className="stat">
          <div className="stat-label">Level two</div>
          <div className="stat-value">{usd(result.secondLineTotal)}</div>
          <div className="stat-note">{result.secondPeople} people · 5%</div>
        </div>
      </div>
      <p className="tiny dim mt-16">
        Total for the period: <b className="lime">{usd(result.total)}</b>. Projection only: depends on plans, actual renewals
        and refunds. Crypto/card payouts carry no network fee.
      </p>
    </div>
  );
}
