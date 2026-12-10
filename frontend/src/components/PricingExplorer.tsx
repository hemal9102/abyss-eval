"use client";

import { useState } from "react";
import type { PlanOffer } from "@shared/plans";
import { amountFor, money, rubFromUsd, tokensShort, type Currency } from "@shared/money";
import { BuyButton } from "./BuyButton";

export function PricingExplorer({ offers, authed, lang = "en", fx = 80, fxEur = 100 }: { offers: PlanOffer[]; authed: boolean; lang?: "en" | "ru"; fx?: number; fxEur?: number }) {
  const [annual, setAnnual] = useState(false);
  const [currency, setCurrency] = useState<Currency>("usd");
  const ru = lang === "ru";
  const monthly = offers.filter((o) => o.days === 30 && o.id !== "enterprise");
  const yearly = offers.filter((o) => o.days === 365);
  const shown = annual ? yearly : monthly;
  const enterprise = offers.find((o) => o.plan === "enterprise");
  const price = (cents: number) => (ru ? rubFromUsd(cents, fx) : money(amountFor(currency, cents, fx, fxEur), currency));
  const ruNames: Record<string, [string, string]> = {
    shadow: ["Тень", "Для работы и текстов"],
    abyss: ["Бездна", "Для профессионалов"],
    team: ["Синдикат", "Для небольшой команды"],
    enterprise: ["Легион", "White-label"],
  };
  const ruPerks: Record<string, string> = {
    "2M tokens per month": "2 млн токенов в месяц",
    "Every preset": "Все режимы",
    "Unlimited history": "История без лимита",
    "Priority queue": "Приоритетная очередь",
    "5M tokens per month": "5 млн токенов в месяц",
    "ABYSS-1 Pro": "ABYSS-1 Pro",
    "Public share links": "Публичные ссылки",
    "API key included": "API-ключ",
    "15M tokens per month": "15 млн токенов в месяц",
    "5 seats": "5 мест",
  };

  return (
    <div>
      <div className="between mb-16">
        <div className="price-toggle" role="tablist" aria-label={ru ? "Период оплаты" : "Billing period"}>
          <button type="button" role="tab" aria-selected={!annual} className={!annual ? "active" : ""} onClick={() => setAnnual(false)}>
            {ru ? "Месяц" : "Monthly"}
          </button>
          <button type="button" role="tab" aria-selected={annual} className={annual ? "active" : ""} onClick={() => setAnnual(true)}>
            {ru ? "Год −17%" : "Yearly −17%"}
          </button>
        </div>
        <div className="row">
          {!ru && (
            <div className="price-toggle" aria-label="Currency">
              {(["usd", "eur"] as const).map((item) => (
                <button key={item} type="button" className={currency === item ? "active" : ""} onClick={() => setCurrency(item)}>{item.toUpperCase()}</button>
              ))}
            </div>
          )}
          <span className="tiny dim">{annual ? (ru ? "Списывается раз в год. Два месяца в подарок." : "Charged once a year. Two months free.") : (ru ? "Без автосписаний. Продлеваешь сам." : "No auto-renewal. Extend manually.")}</span>
        </div>
      </div>
      <div className="plans-grid">
        {shown.map((offer) => (
          <article key={offer.id} className={`plan ${offer.popular ? "plan-popular" : ""}`}>
            {(offer.popular || offer.best) && <span className="plan-tag">{offer.popular ? (ru ? "выбор профи" : "pro choice") : (ru ? "для команды" : "for teams")}</span>}
            <h3 className="plan-name">{ru ? ruNames[offer.id]?.[0] || offer.name : offer.name}</h3>
            <p className="plan-tagline">{ru ? ruNames[offer.id]?.[1] || offer.tagline : offer.tagline}</p>
            <p className="plan-price">
              {price(annual ? Math.round(offer.priceCents / 12) : offer.priceCents)}
              <small> / {ru ? "мес" : "month"}</small>
            </p>
            <p className="plan-credits">{tokensShort(offer.tokens)} {ru ? "токенов в месяц" : "tokens per month"}</p>
            <ul>
              {offer.perks.map((perk) => (
                <li key={perk}>{ru ? ruPerks[perk] || perk : perk}</li>
              ))}
            </ul>
            <div className="row">
              <BuyButton offerId={offer.id} authed={authed} className="btn btn-primary btn-sm" provider="crypto" currency={ru ? "rub" : currency}>
                {ru ? "Оплатить криптой" : "Pay with crypto"}
              </BuyButton>
              <BuyButton offerId={offer.id} authed={authed} className="btn btn-outline btn-sm" provider="card" currency={ru ? "rub" : currency}>
                {ru ? "Карта" : "Card"}
              </BuyButton>
            </div>
          </article>
        ))}
      </div>
      {(annual ? yearly : monthly).length === 0 && <div className="empty">{ru ? "Тарифы не настроены." : "Plans are not configured."}</div>}
      <div className="card-soft mt-24 between">
        <div>
          <h3 className="h3" style={{ fontSize: 20 }}>
            {ru ? "Легион · white-label" : "Legion · white-label"}
          </h3>
          <p className="small muted mt-8">{ru ? "Свой бренд, API, SLA, 50 млн токенов и менеджер. Для агентств и компаний." : "Own brand, API, SLA, 50M tokens and a manager. For agencies and companies."}</p>
        </div>
        <div className="row">
          <span className="mono small">{enterprise ? `${price(enterprise.priceCents)} / ${ru ? "мес" : "mo"}` : ru ? "по запросу" : "on request"}</span>
          {enterprise && (
            <BuyButton offerId={enterprise.id} authed={authed} className="btn btn-outline btn-sm" provider="crypto" currency={ru ? "rub" : currency}>
              {ru ? "Запросить" : "Request"}
            </BuyButton>
          )}
        </div>
      </div>
      <p className="plans-note">
        {ru ? "В цену входит месячный лимит токенов. Лимит обнуляется 1-го числа; пакеты кредитов докупаются отдельно. Цены в USD, крипта фиксируется на checkout." : "Price includes a monthly token limit. The limit resets on the 1st; credit packs are sold separately. Prices in USD, crypto settled at checkout."}
      </p>
    </div>
  );
}
