import "server-only";
import { getSetting } from "./settings";
import { PLANS, YEARLY, TOPUP, type OfferId, type PlanOffer } from "./plans";

const PRICE_KEYS: Partial<Record<OfferId, string>> = {
  shadow: "plan_shadow_price_kop",
  abyss: "plan_abyss_price_kop",
  team: "plan_team_price_kop",
  enterprise: "plan_enterprise_price_kop",
  shadow_year: "plan_shadow_year_price_kop",
  abyss_year: "plan_abyss_year_price_kop",
  team_year: "plan_team_year_price_kop",
  topup: "topup_price_kop",
};

const CREDIT_KEYS: Partial<Record<OfferId, string>> = {
  shadow: "plan_shadow_credits",
  abyss: "plan_abyss_credits",
  team: "plan_team_credits",
  enterprise: "plan_enterprise_credits",
  shadow_year: "plan_shadow_year_credits",
  abyss_year: "plan_abyss_year_credits",
  team_year: "plan_team_year_credits",
  topup: "topup_credits",
};

const TOKEN_KEYS: Partial<Record<OfferId, string>> = {
  shadow: "plan_shadow_tokens",
  abyss: "plan_abyss_tokens",
  team: "plan_team_tokens",
  enterprise: "plan_enterprise_tokens",
  shadow_year: "plan_shadow_year_tokens",
  abyss_year: "plan_abyss_year_tokens",
  team_year: "plan_team_year_tokens",
};

function baseOffer(id: OfferId): PlanOffer | undefined {
  if (id in PLANS) return PLANS[id as keyof typeof PLANS];
  if (id in YEARLY) return YEARLY[id as keyof typeof YEARLY];
  if (id === "topup") return TOPUP;
  return undefined;
}

/** Admin overrides are USD cents in `*_price_kop`. */
export async function getOffer(id: string): Promise<PlanOffer | null> {
  const base = baseOffer(id as OfferId);
  if (!base) return null;
  const priceKey = PRICE_KEYS[id as OfferId];
  const creditKey = CREDIT_KEYS[id as OfferId];
  const tokenKey = TOKEN_KEYS[id as OfferId];
  const price = priceKey ? Number(await getSetting(priceKey)) : base.priceCents;
  const creditCount = creditKey ? Number(await getSetting(creditKey)) : base.credits;
  const tokenCount = tokenKey ? Number(await getSetting(tokenKey)) : base.tokens;
  return {
    ...base,
    priceCents: Number.isFinite(price) && price > 0 ? price : base.priceCents,
    credits: Number.isFinite(creditCount) && creditCount > 0 ? creditCount : base.credits,
    tokens: Number.isFinite(tokenCount) && tokenCount > 0 ? tokenCount : base.tokens,
  };
}

export async function getPublicOffers(): Promise<PlanOffer[]> {
  const ids: OfferId[] = ["shadow", "abyss", "team", "shadow_year", "abyss_year", "team_year"];
  const out: PlanOffer[] = [];
  for (const id of ids) {
    const offer = await getOffer(id);
    if (offer) out.push(offer);
  }
  return out;
}
