import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getDb, initDb } from "@shared/db";
import { usd, usdShort, pct, dateTimeEn } from "@shared/money";
import { getBool, getNumber, getSetting } from "@shared/settings";
import { Sparkline } from "@/components/Sparkline";
import { toggleKillAction } from "./actions";

export const dynamic = "force-dynamic";

function daysAgo(n: number): string {
  return new Date(Date.now() - n * 86_400_000).toISOString();
}

export default async function AdminHome() {
  await requireAdmin();
  await initDb();
  const db = getDb();
  const now = new Date().toISOString();
  const start30 = daysAgo(30);

  const revenueCents = (
    await db.prepare("SELECT COALESCE(SUM(amount_kop),0) AS s FROM invoices WHERE status = 'paid' AND paid_at >= ?").get(start30) as { s: number }
  ).s;
  const cogsMicros = (
    await db.prepare("SELECT COALESCE(SUM(cost_micros),0) AS s FROM usage_logs WHERE created_at >= ?").get(start30) as { s: number }
  ).s;
  const cogsCents = cogsMicros / 10_000;
  const margin = revenueCents > 0 ? ((revenueCents - cogsCents) / revenueCents) * 100 : 0;
  const markup = cogsCents > 0 ? revenueCents / cogsCents : 0;

  const activeSubs = (
    await db.prepare("SELECT COUNT(*) AS n FROM users WHERE plan != 'free' AND plan_until > ? AND role != 'admin'").get(now) as { n: number }
  ).n;
  const retail = await getNumber("credit_retail_cents");
  const outputUsd = await getNumber("price_flash_output_usd");
  const priceMarkup = retail / ((outputUsd / 1_000_000) * 100_000 || 0.1);
  const totalUsers = (await db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n;
  const newUsers = ((await db.prepare("SELECT COUNT(*) AS n FROM users WHERE created_at >= ?").get(daysAgo(7))) as { n: number }).n;
  const activated = ((await db.prepare("SELECT COUNT(DISTINCT user_id) AS n FROM usage_logs").get()) as { n: number }).n;
  const payers = (await db.prepare("SELECT COUNT(DISTINCT user_id) AS n FROM invoices WHERE status = 'paid'").get() as { n: number }).n;
  const pendingInvoices = (
    await db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount_kop),0) AS s FROM invoices WHERE status = 'pending'").get() as { n: number; s: number }
  );
  const payoutsDue = (
    await db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount_kop),0) AS s FROM payouts WHERE status = 'requested'").get() as { n: number; s: number }
  );
  const refPending = Math.max(
    0,
    (
      await db.prepare("SELECT COALESCE(SUM(amount_kop),0) AS s FROM referral_earnings WHERE status IN ('pending','approved')").get() as { s: number }
    ).s -
      (await db.prepare("SELECT COALESCE(SUM(amount_kop),0) AS s FROM payouts WHERE status IN ('requested','paid')").get() as { s: number }).s
  );
  const dailyRows = (await db
    .prepare(
      `SELECT substr(paid_at, 1, 10) AS day, COALESCE(SUM(amount_kop),0) AS revenue FROM invoices
       WHERE status = 'paid' AND paid_at >= ? GROUP BY day ORDER BY day`
    )
    .all(daysAgo(14))) as { day: string; revenue: number }[];
  const dailyCost = (await db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS day, COALESCE(SUM(cost_micros),0)/10000 AS cost FROM usage_logs
       WHERE created_at >= ? GROUP BY day ORDER BY day`
    )
    .all(daysAgo(14))) as { day: string; cost: number }[];
  const days: string[] = [];
  for (let i = 13; i >= 0; i--) days.push(new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10));
  const revenueSeries = days.map((d) => Number(dailyRows.find((r) => r.day === d)?.revenue || 0));
  const costSeries = days.map((d) => Number(dailyCost.find((r) => r.day === d)?.cost || 0));
  const recent = await db.prepare("SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 12").all() as {
    action: string;
    created_at: string;
    entity: string | null;
    entity_id: string | null;
  }[];
  const kill = await getBool("kill_switch");
  const noKey = !(await getSetting("provider_api_key")) && process.env.DEMO_MODE !== "1";
  const model = await getSetting("model_flash");
  const markupTarget = await getNumber("markup");

  return (
    <>
      <div className="admin-head">
        <div>
          <span className="eyebrow">пульт</span>
          <h1>Состояние бизнеса</h1>
        </div>
        <div className="row">
          <span className={`badge ${kill ? "badge-danger" : "badge-live"}`}>{kill ? "чат остановлен" : "чат работает"}</span>
          <form action={toggleKillAction}>
            <button type="submit" className="btn btn-sm btn-outline">
              {kill ? "Включить чат" : "Стоп-кран"}
            </button>
          </form>
        </div>
      </div>

      {(noKey || kill || pendingInvoices.n > 0 || payoutsDue.n > 0) && (
        <div className="stack mb-16">
          {noKey && <div className="alert">Нет ключа провайдера и DEMO_MODE=0 — ответы не пойдут. Добавь ключ или включи демо.</div>}
          {kill && <div className="alert">Стоп-кран опущен: пользователи видят заглушку. Новые ответы не генерируются.</div>}
          {pendingInvoices.n > 0 && (
            <div className="alert">
              {pendingInvoices.n} неоплаченных счетов на {usd(pendingInvoices.s)}. <Link href="/admin/invoices">Проверить</Link>
            </div>
          )}
          {payoutsDue.n > 0 && (
            <div className="alert">
              {payoutsDue.n} заявок на выплату на {usd(payoutsDue.s)}. <Link href="/admin/referrals">Обработать</Link>
            </div>
          )}
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi">
          <div className="kpi-label">Выручка · 30 дн.</div>
          <div className="kpi-value">{usdShort(revenueCents)}</div>
          <div className="kpi-note">оплаченные счета</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Себестоимость · 30 дн.</div>
          <div className="kpi-value">{usdShort(cogsCents)}</div>
          <div className="kpi-note">токены модели (USD)</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Гросс-маржа</div>
          <div className="kpi-value" style={{ color: margin >= 60 ? "#38e58b" : margin >= 35 ? "#ffb020" : "#ff4d6d" }}>
            {pct(margin)}
          </div>
          <div className="kpi-note">после себестоимости, до партнёров/налогов</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Наценка прайса / цель</div>
          <div className="kpi-value">
            ×{priceMarkup.toFixed(1)} <span className="dim" style={{ fontSize: 13 }}>/ ×{markupTarget}</span>
          </div>
          <div className="kpi-note">розница 1к токенов / себестоимость</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Активные подписки</div>
          <div className="kpi-value">{activeSubs}</div>
          <div className="kpi-note">MRR ≈ {usdShort(activeSubs * 1900)}</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Люди</div>
          <div className="kpi-value">{totalUsers}</div>
          <div className="kpi-note">+{newUsers} за 7 дней</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Конверсия в оплату</div>
          <div className="kpi-value">{totalUsers ? pct((payers / totalUsers) * 100) : "—"}</div>
          <div className="kpi-note">{payers} платящих · {activated} активировались</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Партнёрские обязательства</div>
          <div className="kpi-value">{usdShort(refPending)}</div>
          <div className="kpi-note">pending + approved</div>
        </div>
      </div>

      <div className="settings-grid mt-24">
        <div className="panel">
          <div className="panel-head">
            <h2 className="h3" style={{ fontSize: 16 }}>Выручка · 14 дней</h2>
            <span className="badge">{usdShort(revenueSeries.reduce((a, b) => a + b, 0))}</span>
          </div>
          <div className="panel-body">
            <Sparkline values={revenueSeries} />
            <div className="between tiny dim mt-8">
              <span>{days[0].slice(5)}</span>
              <span>сегодня</span>
            </div>
          </div>
        </div>
        <div className="panel">
          <div className="panel-head">
            <h2 className="h3" style={{ fontSize: 16 }}>Себестоимость · 14 дней</h2>
            <span className="badge">{usdShort(costSeries.reduce((a, b) => a + b, 0))}</span>
          </div>
          <div className="panel-body">
            <Sparkline values={costSeries} color="#8b5cf6" />
            <div className="between tiny dim mt-8">
              <span>{days[0].slice(5)}</span>
              <span>сегодня</span>
            </div>
          </div>
        </div>
      </div>

      <div className="settings-grid mt-24">
        <div className="panel">
          <div className="panel-head">
            <h2 className="h3" style={{ fontSize: 16 }}>Модель и экономика</h2>
            <Link href="/admin/settings" className="tiny lime">Настроить</Link>
          </div>
          <div className="panel-body stack">
            <div className="between"><span className="muted small">Flash-модель (ID)</span><span className="mono tiny">{model}</span></div>
            <div className="between"><span className="muted small">Цель наценки</span><span className="mono tiny">×{markupTarget}</span></div>
            <div className="between"><span className="muted small">Режим</span><span className="tiny">{process.env.DEMO_MODE === "1" ? "демо" : "live"}</span></div>
            <div className="between"><span className="muted small">Ключ провайдера</span><span className={`tiny ${await getSetting("provider_api_key") ? "ok" : "danger"}`}>{await getSetting("provider_api_key") ? "есть" : "нет"}</span></div>
            <div className="between"><span className="muted small">Payout-холд</span><span className="mono tiny">{await getNumber("ref_hold_days")} дн.</span></div>
          </div>
        </div>
        <div className="panel">
          <div className="panel-head">
            <h2 className="h3" style={{ fontSize: 16 }}>Журнал</h2>
            <Link href="/admin/audit" className="tiny lime">Весь</Link>
          </div>
          <div className="panel-body stack" style={{ gap: 8 }}>
            {recent.length === 0 && <span className="tiny dim">Пока тихо.</span>}
            {recent.map((row, i) => (
              <div className="between" key={i}>
                <span className="tiny">{row.action}</span>
                <span className="tiny dim">{dateTimeEn(row.created_at)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
