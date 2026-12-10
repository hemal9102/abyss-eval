import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, initDb, randomId } from "@shared/db";
import { randomToken, sha256, verifyPassword } from "@shared/crypto";
import type { User } from "@shared/types";
import { utcDate } from "@shared/money";

const SESSION_COOKIE = "abyss_session";
const SESSION_DAYS = 30;

function secureCookies(): boolean {
  if (process.env.COOKIE_SECURE === "1") return true;
  if (process.env.COOKIE_SECURE === "0") return false;
  return (process.env.APP_URL || "").startsWith("https://");
}

export async function createSession(userId: string, ip?: string, ua?: string): Promise<void> {
  await initDb();
  const raw = randomToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  const db = getDb();
  await db
    .prepare("INSERT INTO sessions (token_hash, user_id, expires_at, ip, ua, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(sha256(raw), userId, expires.toISOString(), ip ?? null, ua ?? null, new Date().toISOString());
  await db
    .prepare(
      "DELETE FROM sessions WHERE user_id = ? AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20)"
    )
    .run(userId, userId);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, raw, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies(),
    path: "/",
    expires,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value;
  if (raw) {
    await initDb();
    await getDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(raw));
  }
  jar.delete(SESSION_COOKIE);
}

export async function getCurrentUser(): Promise<User | null> {
  await initDb();
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const row = (await getDb()
    .prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? LIMIT 1`
    )
    .get(sha256(raw), new Date().toISOString())) as User | undefined;
  if (!row || row.status === "banned") return null;
  return row;
}

export async function syncUserState(user: User): Promise<User> {
  const db = getDb();
  let current = user;
  if (current.plan !== "free" && current.plan_until && current.plan_until < new Date().toISOString()) {
    await db.prepare("UPDATE users SET plan = 'free', plan_until = NULL WHERE id = ?").run(current.id);
    current = { ...current, plan: "free", plan_until: null };
  }
  if (current.plan === "free" && current.role !== "admin") {
    const today = utcDate();
    if (current.free_date !== today) {
      const daily = Number(
        ((await db.prepare("SELECT value FROM settings WHERE key = 'free_daily_credits'").get()) as { value: string } | undefined)?.value || 30
      );
      const target = Math.max(current.credits_milli, daily * 1000);
      await db.prepare("UPDATE users SET credits_milli = ?, free_date = ? WHERE id = ?").run(target, today, current.id);
      current = { ...current, credits_milli: target, free_date: today };
    }
  }
  if (!current.last_seen_at || Date.now() - new Date(current.last_seen_at).getTime() > 300_000) {
    await db.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?").run(new Date().toISOString(), current.id);
  }
  return current;
}

export async function requireUser(nextPath = "/app"): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return syncUserState(user);
}

export async function requireAdmin(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin");
  if (user.role !== "admin") redirect("/app");
  return syncUserState(user);
}

export async function verifyLogin(email: string, password: string): Promise<User | null> {
  await initDb();
  const user = await getDb().prepare("SELECT * FROM users WHERE email = ? COLLATE NOCASE LIMIT 1").get(email) as User | undefined;
  if (!user || user.status === "banned" || !verifyPassword(password, user.password_hash)) return null;
  return user;
}

export async function createMagicToken(userId: string): Promise<string> {
  await initDb();
  const raw = randomToken(24);
  getDb()
    .prepare("INSERT INTO magic_tokens (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .run(sha256(raw), userId, new Date(Date.now() + 20 * 60_000).toISOString(), new Date().toISOString());
  return raw;
}

export async function consumeMagicToken(raw: string): Promise<User | null> {
  await initDb();
  const digest = sha256(raw);
  const claimed = (await getDb()
    .prepare("UPDATE magic_tokens SET used = 1 WHERE token_hash = ? AND used = 0 AND expires_at > ? RETURNING user_id")
    .get(digest, new Date().toISOString())) as { user_id: string } | undefined;
  if (!claimed) return null;
  const user = (await getDb().prepare("SELECT * FROM users WHERE id = ?").get(claimed.user_id)) as User | undefined;
  if (!user || user.status === "banned") return null;
  return user;
}

export async function findOrCreateTelegramUser(
  telegramId: string,
  username: string | null,
  name: string,
  ip: string
): Promise<{ user: User; created: boolean }> {
  await initDb();
  const db = getDb();
  const existing = await db.prepare("SELECT * FROM users WHERE telegram_id = ?").get(telegramId) as User | undefined;
  if (existing) return { user: existing, created: false };
  const id = "usr_tg_" + randomId(10);
  const now = new Date().toISOString();
  await db.prepare(
    `INSERT INTO users (id, email, name, telegram_id, telegram_username, credits_milli, ref_code, signup_ip, created_at)
     VALUES (?, NULL, ?, ?, ?, 0, ?, ?, ?)`
  ).run(id, name, telegramId, username, refCodeSafe(), ip, now);
  const user = await db.prepare("SELECT * FROM users WHERE id = ?").get(id) as User;
  return { user, created: true };
}

function refCodeSafe(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}
