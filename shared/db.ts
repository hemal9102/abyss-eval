import "server-only";
import { Pool, type PoolClient } from "pg";
import { hashPassword } from "./crypto";
import { DEFAULT_PRESETS, DEFAULT_SETTINGS, SCHEMA } from "./schema";

const DEFAULT_URL = "postgresql://postgres:change_me@127.0.0.1:5432/abyss";
const globalForDb = globalThis as unknown as { __abyssPool?: Pool; __abyssInit?: boolean };

export interface Db {
  prepare(sql: string): {
    run(...params: unknown[]): Promise<{ rowCount: number }>;
    get(...params: unknown[]): Promise<any>;
    all(...params: unknown[]): Promise<any[]>;
  };
}

/** SQLite-совместимый SQL → PostgreSQL ($1, $2…). */
export function translate(text: string): string {
  let sql = text.replace(/(\w+)\s*=\s*\?\s+COLLATE\s+NOCASE/g, "lower($1) = lower(?)");
  sql = sql.replace(/COLLATE NOCASE/g, "");
  sql = sql.replace(/\bMAX\(0,/g, "GREATEST(0,");
  sql = sql.replace(/\bLIKE\b/g, "ILIKE");
  let index = 0;
  let quoted = false;
  let out = "";
  for (const char of sql) {
    if (char === "'") quoted = !quoted;
    out += char === "?" && !quoted ? `$${++index}` : char;
  }
  return out;
}

function getPool(): Pool {
  if (!globalForDb.__abyssPool) {
    globalForDb.__abyssPool = new Pool({
      connectionString: process.env.DATABASE_URL || DEFAULT_URL,
      max: 10,
      connectionTimeoutMillis: 10_000,
    });
  }
  return globalForDb.__abyssPool;
}

function bind(runner: Pool | PoolClient): Db {
  const run = (sql: string, params: unknown[]) => runner.query(translate(sql), params);
  return {
    prepare(sql: string) {
      return {
        async run(...params: unknown[]) {
          const result = await run(sql, params);
          return { rowCount: result.rowCount ?? 0 };
        },
        async get(...params: unknown[]) {
          const result = await run(sql, params);
          return result.rows[0];
        },
        async all(...params: unknown[]) {
          const result = await run(sql, params);
          return result.rows;
        },
      };
    },
  };
}

export function getDb(): Db {
  return bind(getPool());
}

export async function closeDb(): Promise<void> {
  if (globalForDb.__abyssPool) {
    await globalForDb.__abyssPool.end();
    globalForDb.__abyssPool = undefined;
  }
}

/** Транзакция: колбэк получает соединение, коммит/откат автоматически. */
export async function tx<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(bind(client));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function randomId(len = 12): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

let initPromise: Promise<void> | null = null;

export function initDb(): Promise<void> {
  if (globalForDb.__abyssInit) return Promise.resolve();
  if (initPromise) return initPromise;
  initPromise = (async () => {
    await getPool().query("SET lock_timeout = '8s'");
    await getPool().query(SCHEMA);
    for (const statement of [
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS intent TEXT NOT NULL DEFAULT 'user'",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS lang TEXT NOT NULL DEFAULT 'ru'",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'rub'",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS utm_source TEXT",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS utm_medium TEXT",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS utm_campaign TEXT",
      "ALTER TABLE invoices ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'rub'",
      "ALTER TABLE invoices ADD COLUMN IF NOT EXISTS amount_minor BIGINT",
      "UPDATE invoices SET amount_minor = amount_kop WHERE amount_minor IS NULL",
      "CREATE INDEX IF NOT EXISTS idx_users_intent ON users(intent, created_at DESC)",
    ]) {
      await getPool().query(statement);
    }
    await getPool().query("CREATE INDEX IF NOT EXISTS idx_usage_user ON usage_logs(user_id, created_at DESC)");
    await getPool().query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_name = 'usage_logs' AND column_name = 'cost_milli_rub') THEN
          ALTER TABLE usage_logs RENAME COLUMN cost_milli_rub TO cost_micros;
        END IF;
      END $$;
    `);
    const db = getDb();
    const now = new Date().toISOString();
    const legacyValues: Record<string, string> = {
      plan_shadow_credits: "800",
      plan_abyss_price_kop: "249000",
      plan_abyss_credits: "2200",
      plan_team_credits: "6000",
      plan_enterprise_credits: "30000",
      plan_shadow_year_credits: "8000",
      plan_abyss_year_price_kop: "2490000",
      plan_abyss_year_credits: "22000",
      plan_team_year_credits: "60000",
    };
    const settingCount = (await db.prepare("SELECT COUNT(*) AS n FROM settings").get()) as { n: number };
    const pricingRow = await db.prepare("SELECT value FROM settings WHERE key = 'pricing_model'").get() as { value: string } | undefined;
    const legacyUsd = Number(settingCount.n) > 0 && !pricingRow;
    const legacyCredits = await db.prepare("SELECT value FROM settings WHERE key = 'plan_abyss_credits'").get() as { value: string } | undefined;
    const legacyPrice = await db.prepare("SELECT value FROM settings WHERE key = 'plan_abyss_price_kop'").get() as { value: string } | undefined;
    const legacyPlan = Boolean(legacyCredits && legacyPrice && legacyCredits.value === "2200" && legacyPrice.value === "249000");
    const insertSetting = "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO NOTHING";
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) await db.prepare(insertSetting).run(key, value, now);
    if (legacyUsd) {
      // Old database stored rubles in *_price_kop and cost_milli_rub.
      const fxRow = await db.prepare("SELECT value FROM settings WHERE key = 'fx_rub'").get() as { value: string } | undefined;
      const fx = Math.max(1, Number(fxRow?.value || 80));
      const oldDefaults: Record<string, number> = {
        plan_shadow_price_kop: 99000,
        plan_abyss_price_kop: 160000,
        plan_team_price_kop: 790000,
        plan_enterprise_price_kop: 4900000,
        plan_shadow_year_price_kop: 990000,
        plan_abyss_year_price_kop: 1600000,
        plan_team_year_price_kop: 7900000,
        topup_price_kop: 29900,
      };
      for (const [key, oldValue] of Object.entries(oldDefaults)) {
        await getPool().query(
          "UPDATE settings SET value = CASE WHEN value = $1 THEN $2 ELSE GREATEST(1, round(value::numeric / $3 * 100))::text END, updated_at = $4 WHERE key = $5",
          [String(oldValue), DEFAULT_SETTINGS[key], fx, now, key]
        );
      }
      for (const table of ["invoices", "referral_earnings", "payouts"]) {
        await getPool().query(`UPDATE ${table} SET amount_kop = GREATEST(1, round(amount_kop::numeric / $1 * 100)) WHERE amount_kop > 0`, [fx]);
      }
      await getPool().query("UPDATE usage_logs SET cost_micros = round(cost_micros::numeric / $1 * 1000)", [fx]);
      await getPool().query("UPDATE settings SET value = '1', updated_at = $1 WHERE key = 'credit_retail_cents'", [now]);
      await getPool().query("UPDATE settings SET value = '20', updated_at = $1 WHERE key = 'ref_min_payout_usd'", [now]);
      await getPool().query("UPDATE settings SET value = '65', updated_at = $1 WHERE key = 'stars_per_usd'", [now]);
      await getPool().query("DELETE FROM settings WHERE key IN ('ref_min_payout_rub', 'stars_per_100_rub', 'credit_retail_rub')");
      await db.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run("pricing_model", "usd_v1", now);
    }
    // Реферальная модель: всегда 5% со всех платежей, без лимита по времени.
    const refModel = await db.prepare("SELECT value FROM settings WHERE key = 'ref_model'").get() as { value: string } | undefined;
    if (refModel?.value !== "v5") {
      for (const [key, value] of [["ref_first_payment_rate", "5"], ["ref_l1_rate", "5"], ["ref_l1_months", "999"], ["ref_l2_rate", "5"], ["ref_l2_months", "999"]]) {
        await db.prepare("UPDATE settings SET value = ?, updated_at = ? WHERE key = ?").run(value, now, key);
      }
      await db.prepare(insertSetting).run("ref_model", "v5", now);
    }
    const providerV = await db.prepare("SELECT value FROM settings WHERE key = 'provider_v'").get() as { value: string } | undefined;
    if (providerV?.value !== "v2") {
      for (const key of ["provider_base_url", "model_flash", "model_pro"]) {
        await db.prepare("UPDATE settings SET value = ?, updated_at = ? WHERE key = ?").run(DEFAULT_SETTINGS[key], now, key);
      }
      await db.prepare(insertSetting).run("provider_v", "v2", now);
    }
    if (legacyPlan) {
      for (const [key, legacy] of Object.entries(legacyValues)) {
        const row = await db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
        if (row && row.value === legacy) await db.prepare("UPDATE settings SET value = ?, updated_at = ? WHERE key = ?").run(DEFAULT_SETTINGS[key], now, key);
      }
    }
    const presetCount = await db.prepare("SELECT COUNT(*) AS n FROM presets").get() as { n: number };
    if (!presetCount.n) {
      for (const preset of DEFAULT_PRESETS) {
        await db.prepare(
          "INSERT INTO presets (id, title, description, emoji, sort, system_prompt, active) VALUES (?, ?, ?, ?, ?, ?, 1)"
        ).run(...preset);
      }
    }
    const langRow = await db.prepare("SELECT value FROM settings WHERE key = 'presets_lang'").get() as { value: string } | undefined;
    if (!langRow || langRow.value !== "en_v1") {
      for (const [id, title, description, , , prompt] of DEFAULT_PRESETS) {
        await db.prepare("UPDATE presets SET title = ?, description = ?, system_prompt = ? WHERE id = ?").run(title, description, prompt, id);
      }
      await db.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run("presets_lang", "en_v1", now);
    }
    const userCount = await db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number };
    if (!userCount.n) {
      const email = (process.env.ADMIN_EMAIL || "admin@abyss.ai").trim().toLowerCase();
      const password = process.env.ADMIN_PASSWORD || "abyss-admin";
      const id = "usr_admin_" + randomId(10);
      await db.prepare(
        `INSERT INTO users (id, email, password_hash, name, role, plan, credits_milli, ref_code, created_at)
         VALUES (?, ?, ?, ?, 'admin', 'enterprise', 100000000, ?, ?)`
      ).run(id, email, hashPassword(password), "Owner", "OWNER", now);
      await db.prepare(
        `INSERT INTO redeem_codes (code, offer_id, max_uses, uses, days, credits, note, created_at) VALUES ('DARKSTART', 'shadow', 500, 0, 7, 300, 'Launch: 7 days of Shadow', ?)`
      ).run(now);
    }
    globalForDb.__abyssInit = true;
  })().catch((error) => {
    initPromise = null;
    globalForDb.__abyssInit = false;
    throw error;
  });
  return initPromise;
}
