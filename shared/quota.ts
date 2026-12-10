import "server-only";
import { getDb, initDb } from "./db";
import { planTokenLimit, type PlanId } from "./plans";

/** Начало текущего месяца (UTC) — окно месячной квоты токенов. */
export function monthStartIso(): string {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return start.toISOString();
}

export async function tokensUsedThisMonth(userId: string): Promise<number> {
  await initDb();
  const row = await (await getDb()
    .prepare(
      "SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0) AS used FROM usage_logs WHERE user_id = ? AND created_at >= ?"
    )
    .get(userId, monthStartIso())) as { used: number } | undefined;
  return Number(row?.used || 0);
}

export interface TokenQuota {
  limit: number;
  used: number;
  remaining: number;
  unlimited: boolean;
}

export async function tokenQuota(user: { id: string; plan: string; role: string }): Promise<TokenQuota> {
  if (user.role === "admin") return { limit: 0, used: 0, remaining: -1, unlimited: true };
  const limit = planTokenLimit(user.plan as PlanId);
  const used = await tokensUsedThisMonth(user.id);
  return { limit, used, remaining: Math.max(0, limit - used), unlimited: false };
}

/** 5 000 000 → «5 млн», 400 000 → «400 тыс.». */
export function tokensShort(value: number): string {
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)} млн`;
  }
  if (value >= 1_000) return `${Math.round(value / 1_000)} тыс.`;
  return String(value);
}
