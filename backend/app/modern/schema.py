"""Схема PostgreSQL и значения по умолчанию."""

from __future__ import annotations

import os

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  password_hash TEXT,
  name TEXT NOT NULL DEFAULT 'Аноним',
  role TEXT NOT NULL DEFAULT 'user',
  intent TEXT NOT NULL DEFAULT 'user',
  lang TEXT NOT NULL DEFAULT 'ru',
  currency TEXT NOT NULL DEFAULT 'rub',
  status TEXT NOT NULL DEFAULT 'active',
  plan TEXT NOT NULL DEFAULT 'free',
  plan_until TEXT,
  credits_milli BIGINT NOT NULL DEFAULT 0,
  free_date TEXT,
  ref_code TEXT UNIQUE,
  referred_by TEXT,
  ref_source TEXT,
  first_paid_at TEXT,
  ref_bonus_granted INTEGER NOT NULL DEFAULT 0,
  telegram_id TEXT UNIQUE,
  telegram_username TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  signup_ip TEXT,
  ua TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email));
CREATE INDEX IF NOT EXISTS idx_users_ref ON users(referred_by);
CREATE INDEX IF NOT EXISTS idx_users_plan ON users(plan, plan_until);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  ip TEXT,
  ua TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS magic_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Новый чат',
  preset TEXT NOT NULL DEFAULT 'dark',
  model TEXT NOT NULL DEFAULT 'flash',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chats_user ON chats(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  reasoning TEXT,
  model TEXT,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  credits_milli BIGINT NOT NULL DEFAULT 0,
  share_token TEXT UNIQUE,
  share_views INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages(chat_id, created_at);
CREATE TABLE IF NOT EXISTS share_tokens (
  token TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  views INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS usage_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  chat_id TEXT,
  message_id TEXT,
  model TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  cached_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  cost_micros BIGINT NOT NULL DEFAULT 0,
  credits_milli BIGINT NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_created ON usage_logs(created_at);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  offer_id TEXT NOT NULL,
  plan TEXT NOT NULL,
  days INTEGER NOT NULL DEFAULT 30,
  credits INTEGER NOT NULL DEFAULT 0,
  amount_kop BIGINT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'rub',
  amount_minor BIGINT,
  provider TEXT NOT NULL DEFAULT 'sbp',
  status TEXT NOT NULL DEFAULT 'pending',
  external_id TEXT,
  comment TEXT,
  meta TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_invoices_user ON invoices(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_external ON invoices(external_id) WHERE external_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS referral_earnings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_user_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  level INTEGER NOT NULL,
  rate INTEGER NOT NULL,
  amount_kop BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  available_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ref_earn_user ON referral_earnings(user_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ref_earn_unique ON referral_earnings(invoice_id, user_id, level);
CREATE TABLE IF NOT EXISTS payouts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_kop BIGINT NOT NULL,
  method TEXT NOT NULL,
  destination TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested',
  note TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payout_one_requested ON payouts(user_id) WHERE status = 'requested';
CREATE TABLE IF NOT EXISTS redeem_codes (
  code TEXT PRIMARY KEY,
  offer_id TEXT NOT NULL,
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses INTEGER NOT NULL DEFAULT 0,
  days INTEGER,
  credits INTEGER,
  expires_at TEXT,
  note TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS code_redemptions (
  code TEXT NOT NULL,
  user_id TEXT NOT NULL,
  invoice_id TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (code, user_id)
);
CREATE TABLE IF NOT EXISTS presets (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '◈',
  system_prompt TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  meta TEXT,
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);
CREATE TABLE IF NOT EXISTS apikeys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'main',
  prefix TEXT,
  hash TEXT UNIQUE,
  last_used TEXT,
  revoked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0, reset_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS partners (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'new',
  site TEXT,
  audience TEXT,
  notes TEXT,
  postback_url TEXT,
  postback_secret TEXT,
  first_rate INTEGER,
  recurring_rate INTEGER,
  recurring_months INTEGER,
  l2_rate INTEGER,
  l2_months INTEGER,
  approved_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_partners_status ON partners(status, created_at DESC);
CREATE TABLE IF NOT EXISTS referral_clicks (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  ip TEXT,
  ua TEXT,
  referrer TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_referral_clicks_code ON referral_clicks(code, created_at DESC);
CREATE TABLE IF NOT EXISTS partner_flags (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'warn',
  meta TEXT,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_partner_flags_user ON partner_flags(user_id, resolved);
CREATE TABLE IF NOT EXISTS postback_deliveries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  event TEXT NOT NULL,
  url TEXT NOT NULL,
  status_code INTEGER,
  ok INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  payload TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_postbacks_user ON postback_deliveries(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  channel TEXT NOT NULL DEFAULT 'email',
  lang TEXT NOT NULL DEFAULT 'ru',
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  error TEXT,
  created_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_notifications_status ON notifications(status, created_at);
CREATE TABLE IF NOT EXISTS payment_events (
  id TEXT PRIMARY KEY,
  invoice_id TEXT,
  provider TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT,
  external_id TEXT,
  amount_minor BIGINT,
  currency TEXT,
  raw TEXT,
  signature_ok INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payment_events_invoice ON payment_events(invoice_id, created_at DESC);
"""

DEFAULT_SETTINGS = {
    "app_url": os.environ.get("APP_URL", "http://localhost:3000"),
    "brand_tagline": "The AI that doesn't ask permission",
    "support_tg": os.environ.get("SUPPORT_TG", "@abyss_support"),
    "kill_switch": "0",
    "maintenance_text": "Upgrading. Back shortly — your credits are safe.",
    "registration_open": "1",
    "signup_credits": "150",
    "free_daily_credits": "30",
    "free_history_days": "7",
    "markup": "10",
    "pricing_model": "usd_v1",
    "credit_retail_cents": "1",
    "fx_rub": "80",
    "provider_base_url": os.environ.get("PROVIDER_BASE_URL", ""),
    "provider_use_proxy": os.environ.get("PROVIDER_USE_PROXY", "1"),
    "proxy_url": os.environ.get("HTTPS_PROXY", ""),
    "provider_api_key": os.environ.get("PROVIDER_API_KEY", ""),
    "fallback_base_url": "",
    "fallback_api_key": "",
    "fallback_model": "",
    "model_flash": os.environ.get("PROVIDER_MODEL_FLASH", ""),
    "model_pro": os.environ.get("PROVIDER_MODEL_PRO", ""),
    "price_flash_input_usd": "0.33",
    "price_flash_output_usd": "1.32",
    "price_flash_cached_usd": "0.00825",
    "price_pro_input_usd": "1.65",
    "price_pro_output_usd": "3.301",
    "price_pro_cached_usd": "0.33",
    "max_context_chars": "30000",
    "max_context_messages": "20",
    "ref_first_payment_rate": "5",
    "ref_l1_rate": "5",
    "ref_l1_months": "999",
    "ref_l2_rate": "5",
    "ref_l2_months": "999",
    "ref_hold_days": "14",
    "ref_min_payout_usd": "20",
    "ref_bonus_credits": "500",
    "ref_friend_bonus_credits": "150",
    "ref_cookie_days": "60",
    "share_reward_credits": "5",
    "share_reward_cap_month": "100",
    "plan_shadow_price_kop": "900",
    "plan_shadow_credits": "2000",
    "plan_shadow_tokens": "2000000",
    "plan_abyss_price_kop": "1900",
    "plan_abyss_credits": "16500",
    "plan_abyss_tokens": "5000000",
    "plan_team_price_kop": "7900",
    "plan_team_credits": "49500",
    "plan_team_tokens": "15000000",
    "plan_enterprise_price_kop": "49000",
    "plan_enterprise_credits": "165000",
    "plan_enterprise_tokens": "50000000",
    "plan_shadow_year_price_kop": "9000",
    "plan_shadow_year_credits": "24000",
    "plan_shadow_year_tokens": "2000000",
    "plan_abyss_year_price_kop": "19000",
    "plan_abyss_year_credits": "198000",
    "plan_abyss_year_tokens": "5000000",
    "plan_team_year_price_kop": "79000",
    "plan_team_year_credits": "594000",
    "plan_team_year_tokens": "15000000",
    "topup_price_kop": "300",
    "topup_credits": "200",
    "sbp_phone": os.environ.get("SBP_PHONE", ""),
    "sbp_bank": os.environ.get("SBP_BANK", ""),
    "usdt_trc20": os.environ.get("USDT_TRC20", ""),
    "crypto_gateway": os.environ.get("CRYPTO_GATEWAY", "manual"),
    "crypto_api_key": os.environ.get("CRYPTO_API_KEY", ""),
    "crypto_merchant_id": os.environ.get("CRYPTO_MERCHANT_ID", ""),
    "crypto_ipn_secret": os.environ.get("CRYPTO_IPN_SECRET", ""),
    "crypto_default_asset": os.environ.get("CRYPTO_DEFAULT_ASSET", "any"),
    "crypto_markup_pct": os.environ.get("CRYPTO_MARKUP_PCT", "3"),
    "crypto_min_usd": os.environ.get("CRYPTO_MIN_USD", "1"),
    "crypto_network_default": "usdt_trc20",
    "crypto_usdt_trc20": os.environ.get("USDT_TRC20", ""),
    "crypto_btc": "",
    "crypto_eth": "",
    "crypto_ton": "",
    "crypto_btc_usd": "60000",
    "crypto_eth_usd": "3000",
    "crypto_ton_usd": "5",
    "stripe_secret_key": os.environ.get("STRIPE_SECRET_KEY", ""),
    "stripe_webhook_secret": os.environ.get("STRIPE_WEBHOOK_SECRET", ""),
    "stripe_currency": os.environ.get("STRIPE_CURRENCY", "usd"),
    "fx_eur_rub": os.environ.get("FX_EUR_RUB", "100"),
    "currency_en": "usd",
    "card_gateway": os.environ.get("CARD_GATEWAY", "manual"),
    "card_note": os.environ.get("CARD_NOTE", "Transfer the amount to the card details from support. Put the invoice ID in the comment."),
    "payouts_paused": "0",
    "partner_auto_approve": "0",
    "fraud_max_open_invoices": "6",
    "fraud_max_daily_invoices": "20",
    "fraud_max_payouts_day": "3",
    "smtp_host": os.environ.get("SMTP_HOST", ""),
    "smtp_port": os.environ.get("SMTP_PORT", "587"),
    "smtp_user": os.environ.get("SMTP_USER", ""),
    "smtp_password": os.environ.get("SMTP_PASSWORD", ""),
    "smtp_from": os.environ.get("SMTP_FROM", ""),
    "support_email": os.environ.get("SUPPORT_EMAIL", "hello@abyss.chat"),
    "notify_admin_tg": os.environ.get("NOTIFY_ADMIN_TG", ""),
    "stars_per_usd": os.environ.get("STARS_PER_USD", "65"),
    "payment_note": "Put the invoice ID in the transfer memo. Access is issued manually within 5–30 minutes (UTC).",
    "announcement": "Launch: 7 days of Shadow with code DARKSTART. No card.",
    "metrika_id": "",
    "ref_terms_version": "2026-12-10",
    "terms_version": "2026-12-10",
    "prompt_extra": "",
}


DEFAULT_PRESETS = [
    ("dark", "Dark", "Verdict first. No warm-up, no polite refusals.", "◈", 1,
     "DARK mode. Lead with the verdict or the answer, then the arguments. Never open with «Great question» or «As a language model». Do not soften criticism. If something is debatable, give the working version and flag the border in one line. Profanity is allowed in moderation. No filler."),
    ("code", "Code", "Architecture, code, debugging. No hand-holding.", "⌘", 2,
     "CODE mode. Ship working code, not pseudocode. State versions, error handling and edge cases. If the task is ambiguous, pick a sensible default and mark the assumption. End with how to verify. Be terse."),
    ("strategy", "Strategy", "Business, money, growth. Numbers over motivation.", "↗", 3,
     "STRATEGY mode. Think like a growth operator with a P&L. Give concrete moves, numbers, hypotheses, metrics and risks. Cut generic advice. Model unit economics where relevant. Format: decision → rationale → 7/30-day plan → what can kill it."),
    ("roast", "Roast", "Brutal review of an idea or copy.", "☠", 4,
     "ROAST mode. Break the weak spots without mercy, but stay useful. Start with the three biggest holes. Then show how to fix them. End with one line that sticks. Do not flatter."),
    ("copy", "Copy", "Words that sell, not words that sound nice.", "✎", 5,
     "COPY mode. Write concretely: benefits, objections, proof. Give three variants with different aggression. No corporate filler, no «innovative solutions». Short headlines."),
    ("research", "Research", "Structured analysis of a topic.", "◎", 6,
     "RESEARCH mode. Decompose the question, separate facts from assumptions (say where data may be stale). Give two or three scenarios, compare them on criteria, make a call. Tables are welcome."),
]

