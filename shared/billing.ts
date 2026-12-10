import "server-only";
import { getDb, initDb, randomId, tx } from "./db";
import { getOffer } from "./offers";
import { getNumber, getSetting } from "./settings";
import { accrueCommissionsTx, grantReferralBonus } from "./referral";
import { audit } from "./audit";
import { amountFor, money, usd, type Currency } from "./money";
import type { Invoice, User } from "./types";
import * as partners from "./partners";
import { adminAlert, queueEmail, receiptEmail } from "./notify";

const PROVIDERS = new Set(["crypto", "stripe", "sbp", "manual", "code", "stars"]);
const PLAN_RANK: Record<string, number> = { free: 0, shadow: 1, abyss: 2, team: 3, enterprise: 4 };

export async function createInvoice(user: User, offerId: string, provider = "crypto", currency = "", network = ""): Promise<Invoice | { error: string }> {
  await initDb();
  const offer = await getOffer(offerId);
  if (!offer || offer.kind === "free") return { error: "Plan not found" };
  if (!PROVIDERS.has(provider)) provider = "crypto";
  if (provider === "manual") provider = "crypto";
  const curr: Currency = (["usd", "eur", "rub"].includes(currency) ? currency : user.currency || "rub") as Currency;
  const db = getDb();
  const stale = new Date(Date.now() - 7 * 86_400_000).toISOString();
  await db.prepare("UPDATE invoices SET status = 'expired' WHERE user_id = ? AND status = 'pending' AND created_at < ?").run(user.id, stale);
  const maxOpen = (await getNumber("fraud_max_open_invoices")) || 8;
  const pending = (
    await db.prepare("SELECT COUNT(*) AS n FROM invoices WHERE user_id = ? AND status IN ('pending','underpaid')").get(user.id) as { n: number }
  ).n;
  if (pending >= maxOpen) return { error: "Too many unpaid invoices. Close or cancel the old ones." };
  const id = "INV-" + randomId(10).toUpperCase();
  const amount = offer.priceCents;
  const minor = amountFor(curr, amount, (await getNumber("fx_rub")) || 80, (await getNumber("fx_eur_rub")) || 100);
  await db.prepare(
    `INSERT INTO invoices (id, user_id, offer_id, plan, days, credits, amount_kop, currency, amount_minor, provider, status, comment, meta, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
  ).run(
    id,
    user.id,
    offer.id,
    offer.plan,
    offer.days,
    offer.credits,
    amount,
    curr,
    minor,
    provider,
    id,
    JSON.stringify({ offerName: offer.name, network: network.slice(0, 20) }),
    new Date().toISOString()
  );
  await audit("invoice.created", { userId: user.id, entity: "invoice", entityId: id, meta: { amount, currency: curr, offerId, provider } });
  return await db.prepare("SELECT * FROM invoices WHERE id = ?").get(id) as Invoice;
}

export function paymentInstructions(
  invoice: Invoice,
  settings: { sbpPhone: string; sbpBank: string; usdt: string; note: string; fx: number }
): string {
  const amount = money(invoice.amount_minor || invoice.amount_kop, invoice.currency);
  if (invoice.provider === "stripe") {
    return `Pay ${amount} by card in the checkout window. Invoice: ${invoice.id}.\n\n${settings.note}`;
  }
  if (invoice.provider === "manual") {
    return `Card transfer: ${amount}. Invoice: ${invoice.id}.\n\n${settings.note}`;
  }
  if (invoice.provider === "crypto" && settings.usdt) {
    return `Send ${amount} in USDT (TRC-20) to:\n${settings.usdt}\n\nPut the invoice ID in the memo field: ${invoice.id}\n\n${settings.note}`;
  }
  return `Send ${amount} via SBP to ${settings.sbpPhone} (${settings.sbpBank}).\n\nPut the invoice ID in the transfer comment: ${invoice.id}\n\n${settings.note}`;
}

interface ApplyOptions {
  days?: number;
  credits?: number;
  amountKop?: number;
  provider?: string;
  externalId?: string | null;
  meta?: Record<string, unknown>;
}

/** Пометить счёт оплаченным и выдать доступ. Возвращает обновлённый счёт или null. */
export async function markInvoicePaid(invoiceId: string, actorId: string | null, opts: ApplyOptions = {}): Promise<Invoice | null> {
  await initDb();
  const db = getDb();
  const settings = {
    firstRate: await getNumber("ref_first_payment_rate"),
    l1: await getNumber("ref_l1_rate"),
    l1Months: await getNumber("ref_l1_months"),
    l2: await getNumber("ref_l2_rate"),
    l2Months: await getNumber("ref_l2_months"),
    holdDays: await getNumber("ref_hold_days"),
  };
  const updated = await tx(async (d) => {
    const invoice = await d.prepare("SELECT * FROM invoices WHERE id = ? FOR UPDATE").get(invoiceId) as Invoice | undefined;
    if (!invoice || !["pending", "underpaid"].includes(invoice.status)) return null;
    const buyer = await d.prepare("SELECT * FROM users WHERE id = ?").get(invoice.user_id) as User | undefined;
    if (!buyer) return null;
    const refRates = buyer.referred_by ? await partners.partnerRates(buyer.referred_by) : null;
    const now = new Date();
    const nowIso = now.toISOString();
    const days = opts.days ?? invoice.days;
    const credits = opts.credits ?? invoice.credits;
    if (invoice.plan === "free" && invoice.credits > 0) {
      await d.prepare("UPDATE users SET credits_milli = credits_milli + ? WHERE id = ?").run(Math.round(credits * 1000), buyer.id);
    } else {
      const untilBase = buyer.plan_until && buyer.plan_until > nowIso ? buyer.plan_until : nowIso;
      const until = new Date(new Date(untilBase).getTime() + days * 86_400_000).toISOString();
      const keepPlan = (PLAN_RANK[buyer.plan] || 0) > (PLAN_RANK[invoice.plan] || 0) ? buyer.plan : invoice.plan;
      await d.prepare("UPDATE users SET plan = ?, plan_until = ?, credits_milli = credits_milli + ? WHERE id = ?").run(
        keepPlan,
        until,
        Math.round(credits * 1000),
        buyer.id
      );
    }
    const isFirst = invoice.amount_kop > 0 && invoice.plan !== "free" && !buyer.first_paid_at;
    if (isFirst) {
      await d.prepare("UPDATE users SET first_paid_at = ? WHERE id = ?").run(nowIso, buyer.id);
      buyer.first_paid_at = nowIso;
    }
    if (invoice.amount_kop > 0 && buyer.referred_by) {
      const effective = refRates
        ? {
            firstRate: refRates.first,
            l1: refRates.recurring,
            l1Months: refRates.recurringMonths,
            l2: refRates.l2,
            l2Months: refRates.l2Months,
            holdDays: settings.holdDays,
          }
        : settings;
      await accrueCommissionsTx(d, invoice, buyer, effective, isFirst);
    }
    await d.prepare("UPDATE invoices SET status = 'paid', paid_at = ?, external_id = COALESCE(?, external_id), provider = COALESCE(?, provider) WHERE id = ?").run(
      nowIso,
      opts.externalId ?? null,
      opts.provider ?? null,
      invoiceId
    );
    return await d.prepare("SELECT * FROM invoices WHERE id = ?").get(invoiceId) as Invoice;
  });
  if (updated) {
    const buyer = await getDb().prepare("SELECT * FROM users WHERE id = ?").get(updated.user_id) as User;
    await grantReferralBonus(buyer);
    await receiptEmail(updated, buyer);
    await audit("invoice.paid", { userId: actorId, entity: "invoice", entityId: invoiceId, meta: { amount: updated.amount_kop, currency: updated.currency } });
    if (buyer?.referred_by) partners.postbackAsync(buyer.referred_by, "payment.succeeded", { invoiceId, buyerId: buyer.id, amount: updated.amount_kop });
  }
  return updated;
}

export async function cancelInvoice(invoiceId: string, actorId: string | null): Promise<boolean> {
  await initDb();
  const changed = await getDb().prepare("UPDATE invoices SET status = 'rejected', meta = COALESCE(meta, '') || ? WHERE id = ? AND status = 'pending'").run("\ncancelled", invoiceId);
  if (changed.rowCount > 0) await audit("invoice.cancelled", { userId: actorId, entity: "invoice", entityId: invoiceId });
  return changed.rowCount > 0;
}

export async function refundInvoice(invoiceId: string, actorId: string | null, note: string): Promise<boolean> {
  await initDb();
  const db = getDb();
  const done = await tx(async (d) => {
    const invoice = await d.prepare("SELECT * FROM invoices WHERE id = ? FOR UPDATE").get(invoiceId) as Invoice | undefined;
    if (!invoice || invoice.status !== "paid") return false;
    await d.prepare("UPDATE invoices SET status = 'refunded', meta = COALESCE(meta, '') || ? WHERE id = ?").run(`\nrefund:${note}`, invoiceId);
    await d.prepare("UPDATE users SET credits_milli = GREATEST(0, credits_milli - ?) WHERE id = ?").run(Math.round(invoice.credits * 1000), invoice.user_id);
    const buyer = await d.prepare("SELECT * FROM users WHERE id = ?").get(invoice.user_id) as User;
    if (buyer && buyer.plan === invoice.plan && buyer.plan_until) {
      const remaining = new Date(new Date(buyer.plan_until).getTime() - invoice.days * 86_400_000);
      if (remaining <= new Date()) await d.prepare("UPDATE users SET plan = 'free', plan_until = NULL WHERE id = ?").run(buyer.id);
      else await d.prepare("UPDATE users SET plan_until = ? WHERE id = ?").run(remaining.toISOString(), buyer.id);
    }
    const stillPaid = await d.prepare("SELECT 1 FROM invoices WHERE user_id = ? AND status = 'paid' AND plan != 'free' LIMIT 1").get(invoice.user_id);
    if (!stillPaid) await d.prepare("UPDATE users SET first_paid_at = NULL, ref_bonus_granted = 0 WHERE id = ?").run(invoice.user_id);
    await d.prepare("UPDATE referral_earnings SET status = 'clawback' WHERE invoice_id = ? AND status IN ('pending','approved')").run(invoiceId);
    return true;
  });
  if (done) await audit("invoice.refunded", { userId: actorId, entity: "invoice", entityId: invoiceId, meta: { note } });
  return done;
}

export async function grantCredits(userId: string, creditCount: number, actorId: string | null, reason: string): Promise<void> {
  await initDb();
  await getDb().prepare("UPDATE users SET credits_milli = credits_milli + ? WHERE id = ?").run(Math.round(creditCount * 1000), userId);
  await audit("credits.granted", { userId: actorId, entity: "user", entityId: userId, meta: { credits: creditCount, reason } });
}

export async function redeemCode(user: User, rawCode: string): Promise<{ ok: true; plan: string; credits: number; days: number } | { ok: false; error: string }> {
  await initDb();
  const code = rawCode.trim().toUpperCase();
  if (!code) return { ok: false, error: "Enter a code" };
  const result = await tx(async (db) => {
    const row = await db.prepare("SELECT * FROM redeem_codes WHERE code = ? FOR UPDATE").get(code) as
      | { code: string; offer_id: string; max_uses: number; uses: number; days: number | null; credits: number | null; expires_at: string | null }
      | undefined;
    if (!row) return { ok: false as const, error: "Code not found" };
    if (row.expires_at && row.expires_at < new Date().toISOString()) return { ok: false as const, error: "Code expired" };
    if (row.uses >= row.max_uses) return { ok: false as const, error: "Code already used" };
    const already = await db.prepare("SELECT 1 FROM code_redemptions WHERE code = ? AND user_id = ?").get(code, user.id);
    if (already) return { ok: false as const, error: "You already redeemed this code" };
    const offer = await getOffer(row.offer_id);
    if (!offer) return { ok: false as const, error: "Broken code" };
    const days = row.days ?? offer.days;
    const creditCount = row.credits ?? offer.credits;
    const invoiceId = "INV-" + randomId(10).toUpperCase();
    await db.prepare(
      `INSERT INTO invoices (id, user_id, offer_id, plan, days, credits, amount_kop, provider, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, 'code', 'pending', ?)`
    ).run(invoiceId, user.id, offer.id, offer.plan, days, creditCount, new Date().toISOString());
    await db.prepare("INSERT INTO code_redemptions (code, user_id, invoice_id, created_at) VALUES (?, ?, ?, ?)").run(
      code,
      user.id,
      invoiceId,
      new Date().toISOString()
    );
    await db.prepare("UPDATE redeem_codes SET uses = uses + 1 WHERE code = ?").run(code);
    return { ok: true as const, invoiceId, plan: offer.plan, credits: creditCount, days };
  });
  if (!result.ok) return result;
  const paid = await markInvoicePaid(result.invoiceId, user.id, { days: result.days, credits: result.credits, provider: "code", meta: { code } });
  if (!paid) return { ok: false, error: "Could not redeem the code" };
  await audit("code.redeemed", { userId: user.id, entity: "code", entityId: code, meta: { invoiceId: result.invoiceId } });
  return { ok: true, plan: result.plan, credits: result.credits, days: result.days };
}

export async function requestPayout(user: User, method: string, destination: string): Promise<{ ok: boolean; error?: string }> {
  await initDb();
  const min = (await getNumber("ref_min_payout_usd")) * 100;
  if (!["usdt", "btc", "sbp", "card"].includes(method)) return { ok: false, error: "Unsupported payout method" };
  if (!destination.trim() || destination.length < 4) return { ok: false, error: "Enter a payout destination" };
  if (method === "btc" && !(destination.startsWith("bc1") || destination.startsWith("1") || destination.startsWith("3")) ) {
    return { ok: false, error: "Enter a valid BTC address" };
  }
  if (method === "usdt" && !(destination.startsWith("T") && destination.length >= 30)) return { ok: false, error: "Enter a valid USDT TRC-20 address" };
  const blocked = await partners.payoutBlockReason(user);
  if (blocked) return { ok: false, error: blocked };
  try {
    const result = await tx(async (db) => {
      await db.prepare("SELECT id FROM users WHERE id = ? FOR UPDATE").get(user.id);
      const approved = (
        await db.prepare("SELECT COALESCE(SUM(amount_kop),0) AS s FROM referral_earnings WHERE user_id = ? AND status IN ('approved','paid')").get(user.id) as {
          s: number;
        }
      ).s;
      const used = (
        await db.prepare("SELECT COALESCE(SUM(amount_kop),0) AS s FROM payouts WHERE user_id = ? AND status IN ('requested','paid')").get(user.id) as {
          s: number;
        }
      ).s;
      const available = approved - used;
      if (available < min) return { ok: false, error: `Minimum payout is ${usd(min)}. Available: ${usd(Math.max(0, available))}.` };
      const pending = await db.prepare("SELECT 1 FROM payouts WHERE user_id = ? AND status = 'requested'").get(user.id);
      if (pending) return { ok: false, error: "A payout request is already being processed" };
      const id = "PAY-" + randomId(8).toUpperCase();
      await db.prepare("INSERT INTO payouts (id, user_id, amount_kop, method, destination, status, created_at) VALUES (?, ?, ?, ?, ?, 'requested', ?)").run(
        id,
        user.id,
        available,
        method,
        destination.trim().slice(0, 200),
        new Date().toISOString()
      );
      return { ok: true, id, amount: available };
    });
    if (result.ok) {
      await audit("payout.requested", { userId: user.id, entity: "payout", entityId: result.id, meta: { amount: result.amount, method } });
      await queueEmail(user.id, user.lang || "en", "Payout requested", `Payout of ${usd(result.amount || 0)} requested via ${method}. We review within 10 business days.`);
      await adminAlert("New payout request", `${user.email} requested ${usd(result.amount || 0)} via ${method}.`);
    }
    return { ok: result.ok, error: result.error };
  } catch (error) {
    const text = String(error).toLowerCase();
    if (text.includes("duplicate") || text.includes("unique")) return { ok: false, error: "A payout request is already being processed" };
    throw error;
  }
}

export async function processPayout(payoutId: string, action: "paid" | "rejected", actorId: string, note = ""): Promise<void> {
  await initDb();
  getDb()
    .prepare("UPDATE payouts SET status = ?, paid_at = ?, note = ? WHERE id = ? AND status = 'requested'")
    .run(action, action === "paid" ? new Date().toISOString() : null, note, payoutId);
  await audit(`payout.${action}`, { userId: actorId, entity: "payout", entityId: payoutId, meta: { note } });
  const payout = await getDb().prepare("SELECT * FROM payouts WHERE id = ?").get(payoutId) as { user_id: string; amount_kop: number } | undefined;
  if (payout) {
    const user = await getDb().prepare("SELECT lang FROM users WHERE id = ?").get(payout.user_id) as { lang: string } | undefined;
    const lang = user?.lang === "ru" ? "ru" : "en";
    await queueEmail(
      payout.user_id,
      lang,
      action === "paid" ? "Payout sent" : "Payout rejected",
      action === "paid" ? `Your payout of ${usd(payout.amount_kop)} has been sent.` : `Your payout request was rejected. ${note}`
    );
  }
}

export async function invoiceInstructions(invoice: Invoice): Promise<string> {
  return paymentInstructions(invoice, {
    sbpPhone: await getSetting("sbp_phone"),
    sbpBank: await getSetting("sbp_bank"),
    usdt: await getSetting("usdt_trc20"),
    note: await getSetting("payment_note"),
    fx: await getNumber("fx_rub"),
  });
}
