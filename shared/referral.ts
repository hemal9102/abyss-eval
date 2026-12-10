import "server-only";
import { getDb, initDb, randomId, type Db } from "./db";
import { getNumber } from "./settings";
import type { Invoice, User } from "./types";
import { audit } from "./audit";
import * as partners from "./partners";

export async function attributeReferral(userId: string, codeRaw: string, ip: string): Promise<boolean> {
  const code = codeRaw.trim().toUpperCase();
  if (!code) return false;
  await initDb();
  const db = getDb();
  const referrer = await db.prepare("SELECT * FROM users WHERE ref_code = ? AND status = 'active' LIMIT 1").get(code) as User | undefined;
  if (!referrer || referrer.id === userId) return false;
  const invited = await db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as User;
  if (invited.referred_by) return false;
  await partners.ensurePartner(referrer.id);
  await db.prepare("UPDATE users SET referred_by = ?, ref_source = ? WHERE id = ?").run(referrer.id, "link", userId);
  const bonus = await getNumber("ref_friend_bonus_credits");
  if (bonus > 0) {
    await db.prepare("UPDATE users SET credits_milli = credits_milli + ? WHERE id = ?").run(Math.round(bonus * 1000), userId);
  }
  const sameIp = Boolean(ip && referrer.signup_ip && referrer.signup_ip === ip);
  if (sameIp) await partners.flagPartner(referrer.id, "same_ip_signup", "warn", { buyerId: userId });
  await audit("referral.attributed", {
    userId,
    entity: "user",
    entityId: referrer.id,
    meta: { code, sameIp },
    ip,
  });
  partners.postbackAsync(referrer.id, "referral.registered", { userId, code, sameIp });
  return true;
}

/** Начисление комиссий. Вызывается внутри транзакции оплаты счёта. */
export async function accrueCommissionsTx(
  db: Db,
  invoice: Invoice,
  buyer: User,
  opts: { firstRate: number; l1: number; l1Months: number; l2: number; l2Months: number; holdDays: number },
  isFirst = false
): Promise<void> {
  if (!buyer.referred_by) return;
  const now = Date.now();
  const firstPaid = buyer.first_paid_at ? new Date(buyer.first_paid_at).getTime() : now;
  const level1 = await db.prepare("SELECT * FROM users WHERE id = ?").get(buyer.referred_by) as User | undefined;
  if (!level1 || level1.status !== "active") return;
  const monthsSinceFirst = (now - firstPaid) / (30 * 86_400_000);
  const availableAt = new Date(now + opts.holdDays * 86_400_000).toISOString();
  const rates = await partners.partnerRates(level1.id);

  const firstRate = Math.min(100, rates.first || opts.firstRate);
  let rate = 0;
  if (isFirst && firstRate > 0) rate = firstRate;
  else if (!isFirst && monthsSinceFirst <= (rates.recurringMonths || opts.l1Months) && (rates.recurring || opts.l1) > 0) rate = rates.recurring || opts.l1;
  if (rate > 0) {
    const amount = Math.floor((invoice.amount_kop * rate) / 100);
    if (amount > 0) {
      await db.prepare(
        `INSERT INTO referral_earnings (id, user_id, source_user_id, invoice_id, level, rate, amount_kop, status, available_at, created_at)
         VALUES (?, ?, ?, ?, 1, ?, ?, 'pending', ?, ?)`
      ).run(randomId(14), level1.id, buyer.id, invoice.id, rate, amount, availableAt, new Date().toISOString());
    }
  }
  if (level1.referred_by && rates.l2 > 0) {
    const level2 = await db.prepare("SELECT * FROM users WHERE id = ?").get(level1.referred_by) as User | undefined;
    if (level2 && level2.status === "active") {
      const firstPaidL1 = level1.first_paid_at ? new Date(level1.first_paid_at).getTime() : firstPaid;
      const monthsL2 = (now - firstPaidL1) / (30 * 86_400_000);
      if (monthsL2 <= rates.l2Months) {
        const amount = Math.floor((invoice.amount_kop * rates.l2) / 100);
        if (amount > 0) {
          await db.prepare(
            `INSERT INTO referral_earnings (id, user_id, source_user_id, invoice_id, level, rate, amount_kop, status, available_at, created_at)
             VALUES (?, ?, ?, ?, 2, ?, ?, 'pending', ?, ?)`
          ).run(randomId(14), level2.id, level1.id, invoice.id, rates.l2, amount, availableAt, new Date().toISOString());
        }
      }
    }
  }
  partners.postbackAsync(level1.id, "commission.accrued", { invoiceId: invoice.id, level: 1, rate, amount: Math.floor((invoice.amount_kop * rate) / 100) });
}

export async function grantReferralBonus(buyer: User): Promise<void> {
  if (!buyer.referred_by || buyer.ref_bonus_granted) return;
  await initDb();
  const db = getDb();
  const referrer = await db.prepare("SELECT * FROM users WHERE id = ?").get(buyer.referred_by) as User | undefined;
  if (!referrer) return;
  await db.prepare("UPDATE users SET ref_bonus_granted = 1 WHERE id = ?").run(buyer.id);
  const bonus = await getNumber("ref_bonus_credits");
  if (bonus > 0) {
    await db.prepare("UPDATE users SET credits_milli = credits_milli + ? WHERE id = ?").run(Math.round(bonus * 1000), referrer.id);
  }
  await audit("referral.bonus", { userId: referrer.id, entity: "user", entityId: buyer.id, meta: { credits: bonus } });
}

export async function releaseEarnings(userId?: string): Promise<void> {
  await initDb();
  const db = getDb();
  const now = new Date().toISOString();
  if (userId) {
    await db.prepare("UPDATE referral_earnings SET status = 'approved' WHERE user_id = ? AND status = 'pending' AND available_at <= ?").run(userId, now);
  } else {
    await db.prepare("UPDATE referral_earnings SET status = 'approved' WHERE status = 'pending' AND available_at <= ?").run(now);
  }
}

export async function referralSummary(userId: string) {
  await initDb();
  await releaseEarnings(userId);
  const db = getDb();
  const totalInvited = ((await db.prepare("SELECT COUNT(*) AS n FROM users WHERE referred_by = ?").get(userId)) as { n: number }).n;
  const payingInvited = (
    await db.prepare("SELECT COUNT(*) AS n FROM users WHERE referred_by = ? AND first_paid_at IS NOT NULL").get(userId) as { n: number }
  ).n;
  const earned = (
    await db.prepare("SELECT COALESCE(SUM(amount_kop), 0) AS s FROM referral_earnings WHERE user_id = ? AND status != 'clawback'").get(userId) as {
      s: number;
    }
  ).s;
  const pending = (
    await db.prepare("SELECT COALESCE(SUM(amount_kop), 0) AS s FROM referral_earnings WHERE user_id = ? AND status = 'pending'").get(userId) as {
      s: number;
    }
  ).s;
  const approved = (
    await db.prepare("SELECT COALESCE(SUM(amount_kop), 0) AS s FROM referral_earnings WHERE user_id = ? AND status IN ('approved','paid')").get(userId) as {
      s: number;
    }
  ).s;
  const paidOut = (
    await db.prepare("SELECT COALESCE(SUM(amount_kop), 0) AS s FROM payouts WHERE user_id = ? AND status IN ('requested','paid')").get(userId) as {
      s: number;
    }
  ).s;
  const level2 = (await db.prepare("SELECT COUNT(*) AS n FROM users u JOIN users p ON u.referred_by = p.id WHERE p.referred_by = ?").get(userId) as { n: number }).n;
  const hasPendingPayout = Boolean(await db.prepare("SELECT 1 FROM payouts WHERE user_id = ? AND status = 'requested'").get(userId));
  return {
    totalInvited,
    payingInvited,
    earned,
    pending,
    available: Math.max(0, approved - paidOut),
    paidOut,
    level2,
    hasPendingPayout,
  };
}

export async function earningsHistory(userId: string) {
  await initDb();
  return (await getDb()
    .prepare(
      `SELECT e.*, u.name AS source_name FROM referral_earnings e
       LEFT JOIN users u ON u.id = e.source_user_id
       WHERE e.user_id = ? ORDER BY e.created_at DESC LIMIT 100`
    )
    .all(userId)) as (Record<string, unknown> & { source_name: string | null; amount_kop: number; status: string; created_at: string; level: number })[];
}
