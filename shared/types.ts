export type Role = "user" | "admin";
export type UserStatus = "active" | "banned";
export type Plan = "free" | "shadow" | "abyss" | "team" | "enterprise";

export interface User {
  id: string;
  email: string | null;
  password_hash: string | null;
  name: string;
  role: Role;
  intent: "user" | "partner";
  lang: "ru" | "en";
  currency: "usd" | "eur" | "rub";
  status: UserStatus;
  plan: string;
  plan_until: string | null;
  credits_milli: number;
  free_date: string | null;
  ref_code: string;
  referred_by: string | null;
  ref_source: string | null;
  first_paid_at: string | null;
  ref_bonus_granted: number;
  telegram_id: string | null;
  telegram_username: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  signup_ip: string | null;
  ua: string | null;
  created_at: string;
  last_seen_at: string | null;
}

export interface Chat {
  id: string;
  user_id: string;
  title: string;
  preset: string;
  model: string;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  chat_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  reasoning: string | null;
  model: string | null;
  prompt_tokens: number;
  completion_tokens: number;
  credits_milli: number;
  share_token: string | null;
  created_at: string;
}

export interface Preset {
  id: string;
  title: string;
  description: string;
  emoji: string;
  system_prompt: string;
  sort: number;
  active: number;
}

export interface Invoice {
  id: string;
  user_id: string;
  offer_id: string;
  plan: string;
  days: number;
  credits: number;
  /** Base price in USD cents. */
  amount_kop: number;
  currency: "usd" | "eur" | "rub";
  /** Charged amount in the currency's minor unit. */
  amount_minor: number | null;
  provider: string;
  status: "pending" | "paid" | "rejected" | "refunded" | "expired" | "underpaid";
  external_id: string | null;
  comment: string | null;
  meta: string | null;
  created_at: string;
  paid_at: string | null;
}

export interface ReferralEarning {
  id: string;
  user_id: string;
  source_user_id: string;
  invoice_id: string;
  level: 1 | 2;
  rate: number;
  /** USD cents. */
  amount_kop: number;
  status: "pending" | "approved" | "paid" | "clawback";
  available_at: string;
  created_at: string;
}

export interface Payout {
  id: string;
  user_id: string;
  /** USD cents. */
  amount_kop: number;
  method: string;
  destination: string;
  status: "requested" | "paid" | "rejected";
  note: string | null;
  created_at: string;
  paid_at: string | null;
}
