export type PlanId = "free" | "shadow" | "abyss" | "team" | "enterprise";
export type OfferId = PlanId | "shadow_year" | "abyss_year" | "team_year" | "topup";

export interface PlanOffer {
  id: OfferId;
  plan: PlanId;
  name: string;
  tagline: string;
  /** USD cents. */
  priceCents: number;
  credits: number;
  tokens: number;
  days: number;
  model: "flash" | "pro";
  maxOutput: number;
  seats: number;
  popular?: boolean;
  best?: boolean;
  kind: "free" | "plan" | "topup";
  perks: string[];
}

/**
 * Default catalogue. Admin overrides live in settings under
 * plan_<id>_price_kop (USD cents), plan_<id>_credits and plan_<id>_tokens.
 * 1 credit ≈ $0.01 retail; 1M Flash output tokens costs us about $1.32.
 * `tokens` is a hard monthly limit (input + output).
 */
export const PLANS: Record<PlanId, PlanOffer> = {
  free: {
    id: "free",
    plan: "free",
    name: "Spark",
    tagline: "Try it without a card",
    priceCents: 0,
    credits: 30,
    tokens: 1_000_000,
    days: 0,
    model: "flash",
    maxOutput: 2048,
    seats: 1,
    kind: "free",
    perks: ["150 credits on signup", "40,000 tokens per day", "7-day history", "No card, no VPN"],
  },
  shadow: {
    id: "shadow",
    plan: "shadow",
    name: "Shadow",
    tagline: "For work and copy",
    priceCents: 900,
    credits: 2000,
    tokens: 2_000_000,
    days: 30,
    model: "flash",
    maxOutput: 4096,
    seats: 1,
    kind: "plan",
    perks: ["2M tokens per month", "Every preset", "Unlimited history", "Priority queue"],
  },
  abyss: {
    id: "abyss",
    plan: "abyss",
    name: "Abyss",
    tagline: "For professionals",
    priceCents: 1900,
    credits: 16500,
    tokens: 5_000_000,
    days: 30,
    model: "pro",
    maxOutput: 8192,
    seats: 1,
    popular: true,
    kind: "plan",
    perks: [
      "5M tokens per month",
      "ABYSS-1 Pro",
      "Long answers up to 8,192 tokens",
      "Public share links",
      "API key included",
    ],
  },
  team: {
    id: "team",
    plan: "team",
    name: "Syndicate",
    tagline: "Five seats, one brain",
    priceCents: 7900,
    credits: 49500,
    tokens: 15_000_000,
    days: 30,
    model: "pro",
    maxOutput: 8192,
    seats: 5,
    best: true,
    kind: "plan",
    perks: [
      "15M tokens per team",
      "5 members",
      "Shared preset library",
      "ABYSS-1 Pro for everyone",
      "Invoice and seat management",
    ],
  },
  enterprise: {
    id: "enterprise",
    plan: "enterprise",
    name: "Legion",
    tagline: "White-label and API",
    priceCents: 49000,
    credits: 165000,
    tokens: 50_000_000,
    days: 30,
    model: "pro",
    maxOutput: 16384,
    seats: 25,
    kind: "plan",
    perks: [
      "50M tokens",
      "White-label and custom domain",
      "API access",
      "99.5% SLA and account manager",
      "Contract and invoices",
    ],
  },
};

export const YEARLY: Record<"shadow_year" | "abyss_year" | "team_year", PlanOffer> = {
  shadow_year: {
    ...PLANS.shadow,
    id: "shadow_year",
    name: "Shadow · annual",
    tagline: "Two months free",
    priceCents: 9000,
    credits: 24000,
    tokens: 2_000_000,
    days: 365,
    perks: ["2M tokens every month", "Price of 10 months", "Everything in Shadow", "Credits never expire while subscribed"],
  },
  abyss_year: {
    ...PLANS.abyss,
    id: "abyss_year",
    name: "Abyss · annual",
    tagline: "Two months free",
    priceCents: 19000,
    credits: 198000,
    tokens: 5_000_000,
    days: 365,
    perks: ["5M tokens every month", "Price of 10 months", "Everything in Abyss", "Credits never expire while subscribed"],
  },
  team_year: {
    ...PLANS.team,
    id: "team_year",
    name: "Syndicate · annual",
    tagline: "Two months free",
    priceCents: 79000,
    credits: 594000,
    tokens: 15_000_000,
    days: 365,
    perks: ["15M tokens every month", "Price of 10 months", "Everything in Syndicate", "Priority support"],
  },
};

export const TOPUP: PlanOffer = {
  id: "topup",
  plan: "free",
  name: "Top-up · 200 credits",
  tagline: "Add to any plan",
  priceCents: 300,
  credits: 200,
  tokens: 200_000,
  days: 0,
  model: "flash",
  maxOutput: 4096,
  seats: 1,
  kind: "topup",
  perks: ["200 credits", "Never expire", "Stack as many as you want"],
};

export const ALL_OFFERS: PlanOffer[] = [
  PLANS.shadow,
  PLANS.abyss,
  PLANS.team,
  YEARLY.shadow_year,
  YEARLY.abyss_year,
  YEARLY.team_year,
  TOPUP,
];

export function offerById(id: string): PlanOffer | undefined {
  if (id in PLANS) return PLANS[id as PlanId];
  if (id in YEARLY) return YEARLY[id as keyof typeof YEARLY];
  if (id === "topup") return TOPUP;
  return undefined;
}

export function planModelAllowed(plan: PlanId): boolean {
  return plan === "abyss" || plan === "team" || plan === "enterprise";
}

export function planMaxOutput(plan: PlanId): number {
  return PLANS[plan]?.maxOutput ?? 2048;
}

export function planTokenLimit(plan: PlanId): number {
  return PLANS[plan]?.tokens ?? PLANS.free.tokens;
}

export function planCreditsDefault(plan: PlanId): number {
  return PLANS[plan]?.credits ?? 30;
}
