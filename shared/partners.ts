import "server-only";
import { createHmac } from "node:crypto";
import { getDb, initDb, randomId } from "./db";
import { getBool, getNumber, getSetting } from "./settings";
import type { User } from "./types";

export interface Partner {
  user_id: string;
  status: "new" | "active" | "paused" | "rejected";
  site: string | null;
  audience: string | null;
  notes: string | null;
  postback_url: string | null;
  first_rate: number | null;
  recurring_rate: number | null;
  recurring_months: number | null;
  l2_rate: number | null;
  l2_months: number | null;
  created_at: string;
}

export async function ensurePartner(userId: string): Promise<void> {
  await initDb();
  const exists = await getDb().prepare("SELECT 1 FROM partners WHERE user_id = ?").get(userId);
  if (exists) return;
  const approved = await getBool("partner_auto_approve");
  const now = new Date().toISOString();
  await getDb()
    .prepare("INSERT INTO partners (user_id, status, approved_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id) DO NOTHING")
    .run(userId, approved ? "active" : "new", approved ? now : null, now, now);
}

export async function getPartner(userId: string): Promise<Partner> {
  await initDb();
  let row = (await getDb().prepare("SELECT * FROM partners WHERE user_id = ?").get(userId)) as Partner | undefined;
  if (!row) {
    await ensurePartner(userId);
    row = (await getDb().prepare("SELECT * FROM partners WHERE user_id = ?").get(userId)) as Partner;
  }
  return row;
}

export async function partnerRates(partnerId: string) {
  const partner = (await getDb().prepare("SELECT * FROM partners WHERE user_id = ?").get(partnerId)) as Partner | undefined;
  const pick = async (custom: number | null | undefined, key: string) => (custom == null ? getNumber(key) : custom);
  return {
    first: Math.min(100, Math.max(0, await pick(partner?.first_rate, "ref_first_payment_rate"))),
    recurring: Math.min(100, Math.max(0, await pick(partner?.recurring_rate, "ref_l1_rate"))),
    recurringMonths: Math.max(0, await pick(partner?.recurring_months, "ref_l1_months")),
    l2: Math.min(100, Math.max(0, await pick(partner?.l2_rate, "ref_l2_rate"))),
    l2Months: Math.max(0, await pick(partner?.l2_months, "ref_l2_months")),
  };
}

export async function flagPartner(partnerId: string, kind: string, severity: "info" | "warn" | "high" = "warn", meta: Record<string, unknown> = {}) {
  await getDb()
    .prepare("INSERT INTO partner_flags (id, user_id, kind, severity, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run("flg_" + randomId(12), partnerId, kind.slice(0, 40), severity, JSON.stringify(meta), new Date().toISOString());
}

export async function partnerStats(partnerId: string) {
  const db = getDb();
  const clicks = ((await db.prepare("SELECT COUNT(*) AS n FROM referral_clicks c JOIN users u ON u.ref_code = c.code WHERE u.id = ?").get(partnerId)) as { n: number }).n;
  const invited = ((await db.prepare("SELECT COUNT(*) AS n FROM users WHERE referred_by = ?").get(partnerId)) as { n: number }).n;
  const paying = ((await db.prepare("SELECT COUNT(*) AS n FROM users WHERE referred_by = ? AND first_paid_at IS NOT NULL").get(partnerId)) as { n: number }).n;
  return { clicks, invited, paying, conversion: invited ? (paying / invited) * 100 : 0 };
}

export async function recentClicks(partnerId: string, limit = 20) {
  return await getDb()
    .prepare("SELECT c.* FROM referral_clicks c JOIN users u ON u.ref_code = c.code WHERE u.id = ? ORDER BY c.created_at DESC LIMIT ?")
    .all(partnerId, limit);
}

export async function setPartnerStatus(partnerId: string, status: Partner["status"]) {
  await ensurePartner(partnerId);
  await getDb()
    .prepare("UPDATE partners SET status = ?, approved_at = COALESCE(approved_at, ?), updated_at = ? WHERE user_id = ?")
    .run(status, status === "active" ? new Date().toISOString() : null, new Date().toISOString(), partnerId);
}

export async function updatePartner(partnerId: string, patch: Partial<Partner>) {
  await ensurePartner(partnerId);
  if (patch.postback_url) {
    const current = (await getDb().prepare("SELECT postback_secret FROM partners WHERE user_id = ?").get(partnerId)) as { postback_secret: string | null } | undefined;
    if (!current?.postback_secret) patch = { ...patch, ...({ postback_secret: randomId(24) } as Partial<Partner>) };
  }
  const fields: string[] = [];
  const values: unknown[] = [];
  for (const key of ["site", "audience", "notes", "postback_url", "postback_secret", "first_rate", "recurring_rate", "recurring_months", "l2_rate", "l2_months"]) {
    if (key in patch) {
      fields.push(`${key} = ?`);
      values.push((patch as Record<string, unknown>)[key]);
    }
  }
  if (!fields.length) return;
  fields.push("updated_at = ?");
  values.push(new Date().toISOString(), partnerId);
  await getDb().prepare(`UPDATE partners SET ${fields.join(", ")} WHERE user_id = ?`).run(...values);
}

export async function resolvePartnerFlags(partnerId: string) {
  await getDb().prepare("UPDATE partner_flags SET resolved = 1 WHERE user_id = ?").run(partnerId);
}

export async function partnerFlags(partnerId: string) {
  return await getDb().prepare("SELECT * FROM partner_flags WHERE user_id = ? AND resolved = 0 ORDER BY created_at DESC").all(partnerId);
}

export async function payoutBlockReason(user: User): Promise<string | null> {
  if (await getBool("payouts_paused")) return "Payouts are temporarily paused. We will resume shortly.";
  const partner = await getPartner(user.id);
  if (partner.status !== "active") return "Your partner account is under review. Payouts unlock after approval.";
  const today = new Date().toISOString().slice(0, 10);
  const count = ((await getDb().prepare("SELECT COUNT(*) AS n FROM payouts WHERE user_id = ? AND created_at >= ?").get(user.id, today)) as { n: number }).n;
  if (count >= (await getNumber("fraud_max_payouts_day"))) return "Daily payout request limit reached.";
  return null;
}

export async function sendPostback(partnerId: string, event: string, data: Record<string, unknown>) {
  const partner = (await getDb().prepare("SELECT postback_url, postback_secret FROM partners WHERE user_id = ?").get(partnerId)) as
    | { postback_url: string | null; postback_secret: string | null }
    | undefined;
  if (!partner?.postback_url) return;
  const body = JSON.stringify({ event, sentAt: new Date().toISOString(), data });
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (partner.postback_secret) headers["X-ABYSS-Signature"] = createHmac("sha256", partner.postback_secret).update(body).digest("hex");
  let statusCode: number | null = null;
  let error: string | null = null;
  try {
    const response = await fetch(partner.postback_url, { method: "POST", headers, body, signal: AbortSignal.timeout(8000) });
    statusCode = response.status;
    if (!response.ok) error = (await response.text()).slice(0, 300);
  } catch (err) {
    error = err instanceof Error ? err.message.slice(0, 300) : "postback failed";
  }
  const ok = Boolean(statusCode && statusCode >= 200 && statusCode < 300);
  await getDb()
    .prepare("INSERT INTO postback_deliveries (id, user_id, event, url, status_code, ok, error, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run("pst_" + randomId(14), partnerId, event, partner.postback_url, statusCode, ok ? 1 : 0, error, body.slice(0, 2000), new Date().toISOString());
  if (!ok) await flagPartner(partnerId, "postback_failed", "info", { event, statusCode });
}

export function postbackAsync(partnerId: string, event: string, data: Record<string, unknown>) {
  void sendPostback(partnerId, event, data).catch(() => undefined);
}

export async function partnerSecret(): Promise<string> {
  return (await getSetting("bot_secret")) || randomId(24);
}
