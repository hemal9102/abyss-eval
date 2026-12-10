import "server-only";
import { getDb, initDb, randomId } from "./db";
import { getSetting } from "./settings";
import type { Invoice, User } from "./types";
import { money } from "./money";

export async function queueEmail(userId: string | null, lang: "ru" | "en", subject: string, body: string) {
  await initDb();
  await getDb()
    .prepare("INSERT INTO notifications (id, user_id, channel, lang, subject, body, status, created_at) VALUES (?, ?, 'email', ?, ?, ?, 'queued', ?)")
    .run("ntf_" + randomId(14), userId, lang, subject.slice(0, 180), body, new Date().toISOString());
}

export async function receiptEmail(invoice: Invoice, user: User) {
  const lang = user.lang || "en";
  const amount = money(invoice.amount_minor || invoice.amount_kop, invoice.currency);
  await queueEmail(
    user.id,
    lang,
    lang === "en" ? `Payment received — ${invoice.id}` : `Платёж получен — ${invoice.id}`,
    lang === "en"
      ? `Payment of ${amount} received. Invoice: ${invoice.id}. Thank you.`
      : `Получен платёж ${amount}. Счёт: ${invoice.id}. Спасибо.`
  );
}

export async function adminAlert(subject: string, body: string) {
  await initDb();
  const admin = await getDb().prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1").get() as { id: string } | undefined;
  if (admin) await queueEmail(admin.id, "en", subject, body);
}

export async function supportEmail(): Promise<string> {
  return (await getSetting("support_email")) || "hello@abyss.chat";
}
