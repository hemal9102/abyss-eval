"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getDb, initDb, randomId } from "@shared/db";
import { setSetting } from "@shared/settings";
import { DEFAULT_SETTINGS } from "@shared/defaults";
import { audit } from "@shared/audit";
import { cancelInvoice, grantCredits, markInvoicePaid, processPayout, refundInvoice } from "@shared/billing";
import { hashPassword, randomToken } from "@shared/crypto";
import { passwordError, toInt } from "@shared/validate";
import { getOffer } from "@shared/offers";
import * as partners from "@shared/partners";
import { queueEmail } from "@shared/notify";

const NUMERIC_KEYS = new Set([
  "signup_credits",
  "free_daily_credits",
  "free_history_days",
  "markup",
  "credit_retail_cents",
  "fx_rub",
  "price_flash_input_usd",
  "price_flash_output_usd",
  "price_flash_cached_usd",
  "price_pro_input_usd",
  "price_pro_output_usd",
  "price_pro_cached_usd",
  "max_context_chars",
  "max_context_messages",
  "ref_first_payment_rate",
  "ref_l1_rate",
  "ref_l1_months",
  "ref_l2_rate",
  "ref_l2_months",
  "ref_hold_days",
  "ref_min_payout_usd",
  "ref_bonus_credits",
  "ref_friend_bonus_credits",
  "ref_cookie_days",
  "share_reward_credits",
  "share_reward_cap_month",
  "plan_shadow_price_kop",
  "plan_shadow_credits",
  "plan_shadow_tokens",
  "plan_abyss_price_kop",
  "plan_abyss_credits",
  "plan_abyss_tokens",
  "plan_team_price_kop",
  "plan_team_credits",
  "plan_team_tokens",
  "plan_enterprise_price_kop",
  "plan_enterprise_credits",
  "plan_enterprise_tokens",
  "plan_shadow_year_price_kop",
  "plan_shadow_year_credits",
  "plan_shadow_year_tokens",
  "plan_abyss_year_price_kop",
  "plan_abyss_year_credits",
  "plan_abyss_year_tokens",
  "plan_team_year_price_kop",
  "plan_team_year_credits",
  "plan_team_year_tokens",
  "topup_price_kop",
  "topup_credits",
  "stars_per_usd",
  "crypto_markup_pct",
  "crypto_min_usd",
  "crypto_btc_usd",
  "crypto_eth_usd",
  "crypto_ton_usd",
  "fx_eur_rub",
  "fraud_max_open_invoices",
  "fraud_max_daily_invoices",
  "fraud_max_payouts_day",
  "smtp_port",
]);

function field(fd: FormData, key: string, max = 600): string {
  return String(fd.get(key) || "").trim().slice(0, max);
}

async function actorId(): Promise<string> {
  return (await requireAdmin()).id;
}

export async function toggleKillAction() {
  await initDb();
  const admin = await integerActor();
  const current = await getDb().prepare("SELECT value FROM settings WHERE key = 'kill_switch'").get() as { value: string } | undefined;
  const next = current?.value === "1" ? "0" : "1";
  await setSetting("kill_switch", next);
  await audit("settings.kill_switch", { userId: admin, meta: { next } });
  revalidatePath("/", "layout");
  revalidatePath("/admin");
}

async function integerActor(): Promise<string> {
  return actorId();
}

export async function saveSettingsAction(fd: FormData) {
  await initDb();
  const admin = await actorId();
  const errors: string[] = [];
  for (const [key] of Object.entries(DEFAULT_SETTINGS)) {
    const isBool = key === "kill_switch" || key === "registration_open" || key === "provider_use_proxy";
    if (isBool) {
      if (fd.get("__booleans") === "1") await setSetting(key, fd.get(key) === "1" ? "1" : "0");
      continue;
    }
    if (!fd.has(key)) continue;
    let value = field(fd, key, 14000);
    if (NUMERIC_KEYS.has(key)) {
      const n = Number(value.replace(",", "."));
      if (!Number.isFinite(n) || n < 0) {
        errors.push(key);
        continue;
      }
      let invalid = false;
      if (key === "markup" && (n < 3 || n > 50)) invalid = true;
      if (key === "fx_rub" && n <= 0) invalid = true;
      if (key === "credit_retail_cents" && n <= 0) invalid = true;
      if (key === "ref_min_payout_usd" && n < 1) invalid = true;
      if (key === "stars_per_usd" && n < 1) invalid = true;
      if (invalid) {
        errors.push(key);
        continue;
      }
      value = String(n);
    }
    if (["provider_api_key", "fallback_api_key", "crypto_api_key", "crypto_ipn_secret", "stripe_secret_key", "stripe_webhook_secret"].includes(key) && value.includes("…")) continue;
    if (key === "app_url" && !/^https?:\/\/.+/.test(value)) {
      errors.push(key);
      continue;
    }
    await setSetting(key, value);
  }
  await audit("settings.saved", { userId: admin, meta: { errors } });
  revalidatePath("/", "layout");
  revalidatePath("/admin/settings");
  redirect(`/admin/settings?saved=1${errors.length ? `&warn=${encodeURIComponent(errors.join(", "))}` : ""}`);
}

export async function updateUserAction(fd: FormData) {
  await initDb();
  const admin = await actorId();
  const userId = field(fd, "userId", 60);
  const user = await getDb().prepare("SELECT * FROM users WHERE id = ?").get(userId) as     | { id: string; role: string; plan: string }
    | undefined;
  if (!user) redirect("/admin/users?error=notfound");
  const plan = field(fd, "plan", 20);
  const days = Math.max(0, Math.min(3650, toInt(fd.get("days"), 0)));
  const exactUntil = field(fd, "planUntil", 40);
  const creditsAdd = Math.max(0, Math.min(1_000_000, toInt(fd.get("credits"), 0)));
  const status = field(fd, "status", 10) === "banned" ? "banned" : "active";
  let role = field(fd, "role", 10) === "admin" ? "admin" : "user";
  if (user.role === "admin" && role === "user") {
    const admins = (await getDb().prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").get() as { n: number }).n;
    if (admins <= 1) role = "admin";
  }
  const allowedPlans = ["free", "shadow", "abyss", "team", "enterprise"];
  if (!allowedPlans.includes(plan)) redirect(`/admin/users/${userId}?error=plan`);
  if (plan === "free") {
    await getDb().prepare("UPDATE users SET plan = 'free', plan_until = NULL, status = ?, role = ? WHERE id = ?").run(status, role, userId);
  } else {
    const parsed = exactUntil ? new Date(exactUntil) : null;
    const until = parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : new Date(Date.now() + days * 86_400_000).toISOString();
    await getDb().prepare("UPDATE users SET plan = ?, plan_until = ?, status = ?, role = ? WHERE id = ?").run(plan, until, status, role, userId);
  }
  if (creditsAdd) await grantCredits(userId, creditsAdd, admin, "admin update");
  await audit("user.updated", { userId: admin, entity: "user", entityId: userId, meta: { plan, days, creditsAdd, status, role } });
  revalidatePath(`/admin/users/${userId}`);
  redirect(`/admin/users/${userId}?saved=1`);
}

export async function resetPasswordAction(fd: FormData) {
  await initDb();
  const admin = await actorId();
  const userId = field(fd, "userId", 60);
  const password = String(fd.get("password") || "");
  if (passwordError(password)) redirect(`/admin/users/${userId}?error=password`);
  await getDb().prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(password), userId);
  await getDb().prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
  await audit("user.password_reset", { userId: admin, entity: "user", entityId: userId });
  revalidatePath(`/admin/users/${userId}`);
  redirect(`/admin/users/${userId}?saved=password`);
}

export async function revokeSessionsAction(fd: FormData) {
  await initDb();
  const admin = await actorId();
  const userId = field(fd, "userId", 60);
  await getDb().prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
  await audit("user.sessions_revoked", { userId: admin, entity: "user", entityId: userId });
  redirect(`/admin/users/${userId}?saved=sessions`);
}

export async function invoiceAction(fd: FormData) {
  await initDb();
  const admin = await actorId();
  const invoiceId = field(fd, "invoiceId", 60);
  const action = field(fd, "action", 20);
  if (action === "paid") await markInvoicePaid(invoiceId, admin);
  else if (action === "cancel") await cancelInvoice(invoiceId, admin);
  else if (action === "refund") await refundInvoice(invoiceId, admin, field(fd, "note", 200) || "admin");
  revalidatePath("/admin/invoices");
  revalidatePath("/admin");
  redirect("/admin/invoices?saved=1");
}

export async function payoutAction(fd: FormData) {
  await initDb();
  const admin = await actorId();
  const payoutId = field(fd, "payoutId", 60);
  const action = field(fd, "action", 20) === "paid" ? "paid" : "rejected";
  await processPayout(payoutId, action, admin, field(fd, "note", 200));
  revalidatePath("/admin/referrals");
  redirect("/admin/referrals?saved=1");
}

export async function createCodeAction(fd: FormData) {
  await initDb();
  const admin = await actorId();
  const offerId = field(fd, "offerId", 30);
  const offer = await getOffer(offerId);
  if (!offer || offer.kind === "free") redirect("/admin/codes?error=offer");
  const custom = field(fd, "code", 24).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  const code = custom || "ABYSS-" + randomToken(6).replace(/[-_]/g, "X").toUpperCase();
  const maxUses = Math.max(1, Math.min(1000, toInt(fd.get("maxUses"), 1)));
  const days = Math.max(0, Math.min(3650, toInt(fd.get("days"), 0))) || null;
  const credits = Math.max(0, Math.min(1_000_000, toInt(fd.get("credits"), 0))) || null;
  const ttl = Math.min(365, Math.max(0, toInt(fd.get("ttlDays"), 0)));
  const exists = await getDb().prepare("SELECT 1 FROM redeem_codes WHERE code = ?").get(code);
  if (exists) redirect("/admin/codes?error=exists");
  getDb()
    .prepare(
      "INSERT INTO redeem_codes (code, offer_id, max_uses, uses, days, credits, expires_at, note, created_by, created_at) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?)"
    )
    .run(
      code,
      offer.id,
      maxUses,
      days,
      credits,
      ttl ? new Date(Date.now() + ttl * 86_400_000).toISOString() : null,
      field(fd, "note", 100) || null,
      admin,
      new Date().toISOString()
    );
  await audit("code.created", { userId: admin, entity: "code", entityId: code, meta: { offerId, maxUses, days, credits } });
  revalidatePath("/admin/codes");
  redirect("/admin/codes?saved=1");
}

export async function deleteCodeAction(fd: FormData) {
  await initDb();
  const admin = await actorId();
  const code = field(fd, "code", 30);
  await getDb().prepare("DELETE FROM redeem_codes WHERE code = ?").run(code);
  await audit("code.deleted", { userId: admin, entity: "code", entityId: code });
  revalidatePath("/admin/codes");
  redirect("/admin/codes?saved=1");
}

export async function savePresetAction(fd: FormData) {
  await initDb();
  const admin = await actorId();
  const id = field(fd, "id", 40) || "p_" + randomId(6);
  const title = field(fd, "title", 60);
  const description = field(fd, "description", 160);
  const emoji = field(fd, "emoji", 4) || "◈";
  const systemPrompt = field(fd, "systemPrompt", 4000);
  const sort = toInt(fd.get("sort"), 10);
  const active = fd.get("active") === "1" ? 1 : 0;
  if (!title || !systemPrompt) redirect("/admin/presets?error=fields");
  const exists = await getDb().prepare("SELECT 1 FROM presets WHERE id = ?").get(id);
  if (exists) {
    await getDb().prepare("UPDATE presets SET title = ?, description = ?, emoji = ?, system_prompt = ?, sort = ?, active = ? WHERE id = ?").run(
      title,
      description,
      emoji,
      systemPrompt,
      sort,
      active,
      id
    );
  } else {
    getDb()
      .prepare("INSERT INTO presets (id, title, description, emoji, system_prompt, sort, active) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id, title, description, emoji, systemPrompt, sort, active);
  }
  await audit("preset.saved", { userId: admin, entity: "preset", entityId: id });
  revalidatePath("/admin/presets");
  revalidatePath("/app", "layout");
  redirect("/admin/presets?saved=1");
}

export async function flushNotificationsAction() {
  await requireAdmin();
  const base = process.env.FASTAPI_URL || "http://127.0.0.1:8787";
  await fetch(`${base}/api/admin/notify/flush`, {
    method: "POST",
    headers: { "x-bot-secret": process.env.BOT_SECRET || "" },
  }).catch(() => undefined);
  revalidatePath("/admin/notifications");
}

export async function partnerStatusAction(fd: FormData) {
  await initDb();
  const admin = await actorId();
  const userId = field(fd, "userId", 60);
  const status = field(fd, "status", 20) as "new" | "active" | "paused" | "rejected";
  if (!["new", "active", "paused", "rejected"].includes(status)) redirect("/admin/partners?error=status");
  await partners.setPartnerStatus(userId, status);
  const user = await getDb().prepare("SELECT * FROM users WHERE id = ?").get(userId) as { email: string | null; lang: string } | undefined;
  if (user?.email && status === "active") {
    await queueEmail(userId, user.lang === "ru" ? "ru" : "en", "Partner account approved", "Your partner account is approved. Payouts are unlocked. Keep the audience quality high.");
  }
  await audit("partner.status", { userId: admin, entity: "user", entityId: userId, meta: { status } });
  revalidatePath("/admin/partners");
  redirect(`/admin/partners/${userId}?saved=status`);
}

export async function partnerProfileAction(fd: FormData) {
  await initDb();
  const admin = await actorId();
  const userId = field(fd, "userId", 60);
  await partners.updatePartner(userId, {
    site: field(fd, "site", 180) || null,
    audience: field(fd, "audience", 400) || null,
    notes: field(fd, "notes", 500) || null,
    postback_url: field(fd, "postback_url", 300) || null,
    first_rate: toInt(fd.get("first_rate"), 5),
    recurring_rate: toInt(fd.get("recurring_rate"), 20),
    recurring_months: toInt(fd.get("recurring_months"), 3),
    l2_rate: toInt(fd.get("l2_rate"), 5),
    l2_months: toInt(fd.get("l2_months"), 999),
  });
  await audit("partner.profile", { userId: admin, entity: "user", entityId: userId });
  redirect(`/admin/partners/${userId}?saved=profile`);
}

export async function partnerResolveAction(fd: FormData) {
  await initDb();
  const admin = await actorId();
  const userId = field(fd, "userId", 60);
  await partners.resolvePartnerFlags(userId);
  await audit("partner.flags_resolved", { userId: admin, entity: "user", entityId: userId });
  redirect(`/admin/partners/${userId}?saved=flags`);
}

export async function deletePresetAction(fd: FormData) {
  await initDb();
  const admin = await actorId();
  const id = field(fd, "id", 40);
  const count = (await getDb().prepare("SELECT COUNT(*) AS n FROM presets").get() as { n: number }).n;
  if (count > 1) await getDb().prepare("DELETE FROM presets WHERE id = ?").run(id);
  await audit("preset.deleted", { userId: admin, entity: "preset", entityId: id });
  revalidatePath("/admin/presets");
  redirect("/admin/presets?saved=1");
}
