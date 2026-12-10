"""PostgreSQL access для схемы v2.

Совместимость со старым SQLite-кодом: `?` → `%s`, `MAX(a,b)` → `GREATEST`,
`LIKE` → `ILIKE`, `COLLATE NOCASE` снимается, `INSERT OR IGNORE` → `ON CONFLICT`.
"""

from __future__ import annotations

import os
import re
import secrets
import string
import threading
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

import psycopg

from .crypto import hash_password
from .schema import DEFAULT_PRESETS, DEFAULT_SETTINGS, SCHEMA

DEFAULT_URL = "postgresql://postgres:change_me@127.0.0.1:5432/abyss"


class Row(dict):
    """Строка БД: доступ и по имени, и по индексу (как в sqlite3.Row)."""

    def __getitem__(self, key: Any):
        if isinstance(key, int):
            return list(self.values())[key]
        return super().__getitem__(key)


class TxConn:
    """Обёртка соединения внутри транзакции: принимает `?`-плейсхолдеры."""

    def __init__(self, conn: psycopg.Connection) -> None:
        self.conn = conn

    def execute(self, sql: str, args: tuple = ()):
        return self.conn.execute(translate(sql), args)


def _num(value: Any) -> Any:
    """numeric/bigint из SUM приходят Decimal — приводим к int/float."""
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    return value


def _row_factory(cursor):
    names = [column.name for column in cursor.description or []]

    def make(values):
        return Row((name, _num(value)) for name, value in zip(names, values))

    return make


THREADS = threading.local()
INIT_DONE = False
_lock = threading.Lock()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def database_url() -> str:
    return os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL") or DEFAULT_URL


def db() -> psycopg.Connection:
    conn = getattr(THREADS, "conn", None)
    if conn is None or conn.closed:
        conn = psycopg.connect(database_url(), autocommit=True, connect_timeout=10)
        conn.row_factory = _row_factory
        THREADS.conn = conn
    return conn


def reset() -> None:
    global INIT_DONE
    conn = getattr(THREADS, "conn", None)
    if conn is not None and not conn.closed:
        conn.close()
    THREADS.conn = None
    INIT_DONE = False


def translate(text: str) -> str:
    """SQLite-совместимый SQL → PostgreSQL."""
    text = re.sub(r"(\w+)\s*=\s*\?\s+COLLATE\s+NOCASE", r"lower(\1) = lower(?)", text)
    text = text.replace("COLLATE NOCASE", "")
    text = re.sub(r"\bMAX\(0,", "GREATEST(0,", text)
    text = re.sub(r"\bLIKE\b", "ILIKE", text)
    out: list[str] = []
    index = 0
    quoted = False
    for char in text:
        if char == "'":
            quoted = not quoted
            out.append(char)
        elif char == "?" and not quoted:
            index += 1
            out.append("%s")
        else:
            out.append(char)
    return "".join(out)


def query(sql: str, args: tuple = ()) -> list[Row]:
    with db().cursor() as cur:
        cur.execute(translate(sql), args)
        return list(cur.fetchall())


def one(sql: str, args: tuple = ()) -> Row | None:
    with db().cursor() as cur:
        cur.execute(translate(sql), args)
        return cur.fetchone()


def scalar(sql: str, args: tuple = (), default=0):
    row = one(sql, args)
    if not row or row[0] is None:
        return default
    return row[0]


def execute(sql: str, args: tuple = ()) -> int:
    conn = db()
    with conn.cursor() as cur:
        cur.execute(translate(sql), args)
        changed = cur.rowcount
    conn.commit()
    return int(changed or 0)


def random_id(length: int = 12) -> str:
    alphabet = string.ascii_lowercase + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))


def tx(fn):
    conn = db()
    with conn.transaction():
        return fn(TxConn(conn))


def init_db() -> None:
    global INIT_DONE
    with _lock:
        if INIT_DONE:
            return
        conn = db()
        with conn.cursor() as cur:
            cur.execute(SCHEMA)
            migrations = (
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
            )
            for statement in migrations:
                cur.execute(statement)
            cur.execute("CREATE INDEX IF NOT EXISTS idx_usage_user ON usage_logs(user_id, created_at DESC)")
            cur.execute(
                """
                DO $$
                BEGIN
                  IF EXISTS (SELECT 1 FROM information_schema.columns
                             WHERE table_name = 'usage_logs' AND column_name = 'cost_milli_rub') THEN
                    ALTER TABLE usage_logs RENAME COLUMN cost_milli_rub TO cost_micros;
                  END IF;
                END $$;
                """
            )
        now = now_iso()
        had_settings = bool(scalar("SELECT COUNT(*) FROM settings"))
        legacy_usd = had_settings and one("SELECT 1 FROM settings WHERE key='pricing_model'") is None
        for key, value in DEFAULT_SETTINGS.items():
            conn.execute(
                translate("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO NOTHING"),
                (key, value, now),
            )
        if legacy_usd:
            # Old database stored rubles in *_price_kop and cost_milli_rub.
            # Convert catalogue, ledger and usage to USD cents / USD micros once.
            fx_row = one("SELECT value FROM settings WHERE key='fx_rub'")
            fx = max(1.0, float(fx_row["value"])) if fx_row else 80.0
            old_defaults = {
                "plan_shadow_price_kop": 99000,
                "plan_abyss_price_kop": 160000,
                "plan_team_price_kop": 790000,
                "plan_enterprise_price_kop": 4900000,
                "plan_shadow_year_price_kop": 990000,
                "plan_abyss_year_price_kop": 1600000,
                "plan_team_year_price_kop": 7900000,
                "topup_price_kop": 29900,
            }
            for key, old_value in old_defaults.items():
                target = DEFAULT_SETTINGS[key]
                conn.execute(
                    "UPDATE settings SET value=CASE WHEN value=%s THEN %s ELSE GREATEST(1, round(value::numeric / %s * 100))::text END, updated_at=%s WHERE key=%s",
                    (str(old_value), target, fx, now, key),
                )
            for table in ("invoices", "referral_earnings", "payouts"):
                conn.execute(f"UPDATE {table} SET amount_kop=GREATEST(1, round(amount_kop::numeric / %s * 100)) WHERE amount_kop > 0", (fx,))
            conn.execute("UPDATE usage_logs SET cost_micros=round(cost_micros::numeric / %s * 1000)", (fx,))
            conn.execute("UPDATE settings SET value='1', updated_at=%s WHERE key='credit_retail_cents'", (now,))
            conn.execute("UPDATE settings SET value='20', updated_at=%s WHERE key='ref_min_payout_usd'", (now,))
            conn.execute("UPDATE settings SET value='65', updated_at=%s WHERE key='stars_per_usd'", (now,))
            conn.execute("DELETE FROM settings WHERE key IN ('ref_min_payout_rub','stars_per_100_rub','credit_retail_rub')")
            conn.execute(
                translate("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value=excluded.value"),
                ("pricing_model", "usd_v1", now),
            )
        # Реферальная модель: всегда 5% со всех платежей, без лимита по времени.
        migrated = one("SELECT value FROM settings WHERE key='ref_model'")
        if not migrated or migrated["value"] != "v5":
            for key, value in (
                ("ref_first_payment_rate", "5"),
                ("ref_l1_rate", "5"),
                ("ref_l1_months", "999"),
                ("ref_l2_rate", "5"),
                ("ref_l2_months", "999"),
            ):
                conn.execute("UPDATE settings SET value=%s, updated_at=%s WHERE key=%s", (value, now, key))
            conn.execute(
                translate("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value=excluded.value"),
                ("ref_model", "v5", now),
            )
        api = one("SELECT value FROM settings WHERE key='provider_api_key'")
        if not api or not api["value"]:
            conn.execute(
                "UPDATE settings SET value=%s, updated_at=%s WHERE key='provider_api_key'",
                (DEFAULT_SETTINGS["provider_api_key"], now),
            )
        provider_v = one("SELECT value FROM settings WHERE key='provider_v'")
        if not provider_v or provider_v["value"] != "v2":
            for key in ("provider_base_url", "model_flash", "model_pro"):
                conn.execute("UPDATE settings SET value=%s, updated_at=%s WHERE key=%s", (DEFAULT_SETTINGS[key], now, key))
            conn.execute(
                translate("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value=excluded.value"),
                ("provider_v", "v2", now),
            )
        if not scalar("SELECT COUNT(*) FROM presets"):
            for preset in DEFAULT_PRESETS:
                conn.execute(
                    "INSERT INTO presets (id, title, description, emoji, sort, system_prompt, active) VALUES (%s, %s, %s, %s, %s, %s, 1)",
                    preset,
                )
        lang_row = one("SELECT value FROM settings WHERE key='presets_lang'")
        if not lang_row or lang_row["value"] != "en_v1":
            for preset_id, title, description, _emoji, _sort, prompt in DEFAULT_PRESETS:
                conn.execute(
                    "UPDATE presets SET title=%s, description=%s, system_prompt=%s WHERE id=%s",
                    (title, description, prompt, preset_id),
                )
            conn.execute(
                translate("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value=excluded.value"),
                ("presets_lang", "en_v1", now),
            )
        if not scalar("SELECT COUNT(*) FROM users"):
            email = (os.environ.get("ADMIN_EMAIL") or "admin@abyss.ai").strip().lower()
            password = os.environ.get("ADMIN_PASSWORD") or "abyss-admin"
            uid = "usr_admin_" + random_id(10)
            conn.execute(
                "INSERT INTO users (id, email, password_hash, name, role, plan, credits_milli, ref_code, created_at) VALUES (%s, %s, %s, %s, 'admin', 'enterprise', 100000000, 'OWNER', %s)",
                (uid, email, hash_password(password), "Owner", now),
            )
            conn.execute(
                "INSERT INTO redeem_codes (code, offer_id, max_uses, uses, days, credits, note, created_at) VALUES ('DARKSTART', 'shadow', 500, 0, 7, 300, 'Launch: 7 days of Shadow', %s)",
                (now,),
            )
        conn.commit()
        INIT_DONE = True
