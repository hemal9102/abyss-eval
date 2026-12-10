"""ABYSS demo data. Usage: python backend/scripts/seed.py"""

from __future__ import annotations

import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
ROOT = Path(__file__).resolve().parents[2]
for line in (ROOT / ".env").read_text(encoding="utf-8", errors="replace").splitlines():
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())

sys.path.insert(0, str(ROOT / "backend"))
from app.modern import db as mdb  # noqa: E402
from app.modern.crypto import hash_password  # noqa: E402
from app.modern.schema import SCHEMA  # noqa: E402

today = datetime.now(timezone.utc)


def iso(days: float = 0) -> str:
    return (today - timedelta(days=days)).isoformat(timespec="milliseconds").replace("+00:00", "Z")


mdb.reset()
with mdb.db().cursor() as cur:
    cur.execute("DROP SCHEMA IF EXISTS public CASCADE")
    cur.execute("CREATE SCHEMA public")
    cur.execute(SCHEMA)
mdb.db().commit()
mdb.init_db()
mdb.INIT_DONE = True

admin = mdb.one("SELECT * FROM users WHERE role='admin' LIMIT 1")
pwd = hash_password("demo12345")
admin_pwd = hash_password(os.environ.get("ADMIN_PASSWORD") or "abyss-admin")
if admin:
    mdb.execute("UPDATE users SET password_hash=?, credits_milli=100000000, plan='enterprise', plan_until=? WHERE id=?", (admin_pwd, iso(-365), admin["id"]))

names = [
    ("Mark Volkov", "mark@demo.abyss"), ("Nika Sokolova", "nika@demo.abyss"), ("Timur Akhmetov", "timur@demo.abyss"),
    ("Lena Gromova", "lena@demo.abyss"), ("Slava Kim", "slava@demo.abyss"), ("Dasha Lebedeva", "dasha@demo.abyss"),
    ("Artem Orlov", "artem@demo.abyss"), ("Mila Rae", "mila@demo.abyss"), ("Gosha Mirny", "gosha@demo.abyss"),
    ("Asya Nova", "asya@demo.abyss"), ("Kirill Les", "kirill@demo.abyss"), ("Yulya Polyakova", "yulya@demo.abyss"),
    ("Roma Gamer", "roma@demo.abyss"), ("Sonya Lis", "sonya@demo.abyss"), ("Den Stark", "den@demo.abyss"),
    ("Vika Noch", "vika@demo.abyss"), ("Pasha Kot", "pasha@demo.abyss"), ("Ira Luna", "ira@demo.abyss"),
    ("Matvey Dym", "matvey@demo.abyss"), ("Eva Ray", "eva@demo.abyss"),
]
plans = ["abyss", "team", "team", "abyss", "abyss", "abyss", "shadow", "shadow", "shadow", "shadow", "free", "free", "free", "free", "free", "free", "free", "free", "free", "free"]
prices = {"shadow": 900, "abyss": 1900, "team": 7900}
ids: list[str] = []
for index, (name, email) in enumerate(names):
    user_id = "usr_demo_" + mdb.random_id(8)
    ids.append(user_id)
    plan = plans[index]
    paid = index < 10
    mdb.execute(
        "INSERT INTO users (id, email, password_hash, name, plan, plan_until, credits_milli, ref_code, referred_by, first_paid_at, signup_ip, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '127.0.0.1', ?, ?)",
        (user_id, email, pwd, name, plan, iso(-20 - index) if paid else None, 1200000 + index * 200000 if paid else 150000,
         f"DEMO{index + 1:02d}", ids[(index - 1) // 2] if index > 0 else None, iso(14 - (index % 8)) if paid else None, iso(30 - index), iso(index % 5)),
    )
    if paid:
        for part in range(2):
            mdb.execute(
                "INSERT INTO invoices (id, user_id, offer_id, plan, days, credits, amount_kop, provider, status, created_at, paid_at) VALUES (?, ?, ?, ?, 30, ?, ?, ?, 'paid', ?, ?)",
                ("INV-DEMO" + mdb.random_id(8).upper(), user_id, plan, plan, 2000 if plan == "shadow" else 16500, prices[plan],
                 "crypto" if part == 0 else "stripe", iso(12 - (index % 10)), iso(12 - (index % 10))),
            )
    for u in range(80 if paid else 8):
        cost = 700 + (u % 10) * 40 if u % 4 == 0 else 200 + (u % 10) * 20
        mdb.execute(
            "INSERT INTO usage_logs (id, user_id, model, prompt_tokens, completion_tokens, cost_micros, credits_milli, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            ("use_" + mdb.random_id(12), user_id, "pro" if u % 4 == 0 else "flash", 800 + u * 20, 600 + u * 50, cost, 6000 + u * 50, iso(u % 14)),
        )

counter = 0
for row in mdb.query("SELECT i.*, u.referred_by FROM invoices i JOIN users u ON u.id = i.user_id WHERE u.referred_by IS NOT NULL"):
    counter += 1
    mdb.execute(
        "INSERT INTO referral_earnings (id, user_id, source_user_id, invoice_id, level, rate, amount_kop, status, available_at, created_at) VALUES (?, ?, ?, ?, 1, 100, ?, ?, ?, ?)",
        ("earn_" + mdb.random_id(12), row["referred_by"], row["user_id"], row["id"], row["amount_kop"],
         "pending" if counter % 3 == 0 else "approved", iso(-2), iso(10)),
    )

mdb.execute("INSERT INTO payouts (id, user_id, amount_kop, method, destination, status, created_at) VALUES ('PAY-DEMO1', ?, 1800, 'usdt', 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE', 'requested', ?)", (ids[0], iso(1)))

chat_id = "cht_demo_" + mdb.random_id(8)
mdb.execute("INSERT INTO chats (id, user_id, title, preset, model, created_at, updated_at) VALUES (?, ?, ?, 'dark', 'pro', ?, ?)", (chat_id, ids[0], "Agency offer teardown", iso(1), iso(1)))
mdb.execute("INSERT INTO messages (id, chat_id, role, content, created_at) VALUES ('msg_demo_u', ?, 'user', ?, ?)", (chat_id, "Tear down my offer: websites in 7 days.", iso(1)))
mdb.execute(
    "INSERT INTO messages (id, chat_id, role, content, model, completion_tokens, share_token, created_at) VALUES ('msg_demo_a', ?, 'assistant', ?, 'pro', 420, 's_demo123456789012', ?)",
    (chat_id, "**Verdict:** “websites in 7 days” is a feature, not a position.\n\nPick a niche, take responsibility for the outcome, and show three cases.", iso(1)),
)
mdb.execute("INSERT INTO share_tokens (token, message_id, views, created_at) VALUES ('s_demo123456789012', 'msg_demo_a', 42, ?)", (iso(1),))
mdb.execute("INSERT INTO audit_log (id, user_id, action, entity, entity_id, created_at) VALUES ('aud_seed', ?, 'seed.demo', 'system', 'seed', ?)", (admin["id"] if admin else None, iso(0)))

print("Seeded users:", mdb.scalar("SELECT COUNT(*) FROM users"))
print("Admin:", admin["email"] if admin else "-")
print("Demo login: mark@demo.abyss / demo12345 · promo code DARKSTART")
