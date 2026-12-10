import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getDb, initDb } from "@shared/db";
import { dateTimeEn, usd, usdShort } from "@shared/money";
import { getNumber } from "@shared/settings";
import { payoutAction } from "../actions";
import type { Payout } from "@shared/types";

export const dynamic = "force-dynamic";

export default async function AdminReferralsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requireAdmin();
  await initDb();
  const params = await searchParams;
  const db = getDb();
  const payouts = (await db
    .prepare(
      `SELECT p.*, u.name AS user_name, u.email AS user_email FROM payouts p JOIN users u ON u.id = p.user_id
       WHERE p.status = 'requested' ORDER BY p.created_at ASC`
    )
    .all()) as (Payout & { user_name: string; user_email: string | null })[];
  const payoutAll = await db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount_kop),0) AS s FROM payouts WHERE status = 'requested'").get() as { n: number; s: number };
  const paidPayouts = await db.prepare("SELECT COALESCE(SUM(amount_kop),0) AS s FROM payouts WHERE status = 'paid'").get() as { s: number };
  const earnings = (await db
    .prepare(
      `SELECT e.*, u.name AS user_name FROM referral_earnings e JOIN users u ON u.id = e.user_id
       WHERE e.status != 'clawback' ORDER BY e.created_at DESC LIMIT 80`
    )
    .all()) as (Record<string, unknown> & { id: string; user_name: string; amount_kop: number; status: string; level: number; created_at: string })[];
  const pendingEarnings = await db.prepare("SELECT COALESCE(SUM(amount_kop),0) AS s FROM referral_earnings WHERE status = 'pending'").get() as { s: number };
  const approvedEarnings = await db.prepare("SELECT COALESCE(SUM(amount_kop),0) AS s FROM referral_earnings WHERE status = 'approved'").get() as { s: number };
  const payoutReserved = await db.prepare("SELECT COALESCE(SUM(amount_kop),0) AS s FROM payouts WHERE status IN ('requested','paid')").get() as { s: number };
  const readyToPay = Math.max(0, approvedEarnings.s - payoutReserved.s);
  const top = (await db
    .prepare(
      `SELECT u.name, u.email, u.ref_code, COALESCE(SUM(e.amount_kop),0) AS total, COUNT(DISTINCT e.source_user_id) AS people
       FROM referral_earnings e JOIN users u ON u.id = e.user_id WHERE e.status != 'clawback'
       GROUP BY u.id ORDER BY total DESC LIMIT 20`
    )
    .all()) as { name: string; email: string | null; ref_code: string; total: number; people: number }[];
  const l1 = await getNumber("ref_l1_rate");
  const l2 = await getNumber("ref_l2_rate");
  const hold = await getNumber("ref_hold_days");

  return (
    <>
      <div className="admin-head">
        <div><span className="eyebrow">сеть</span><h1>Партнёры</h1></div>
        <div className="row"><span className="badge badge-warn">{payoutAll.n} выводов · {usd(payoutAll.s)}</span><span className="badge">выплачено {usdShort(paidPayouts.s)}</span><a href="/api/admin/referrals/export" className="btn btn-sm btn-outline">CSV</a></div>
      </div>
      {params.saved && <div className="form-ok mb-16">Обработано.</div>}
      <div className="kpi-grid mb-16">
        <div className="kpi"><div className="kpi-label">Ставки</div><div className="kpi-value">{l1}% / {l2}%</div><div className="kpi-note">уровень 1 / уровень 2</div></div>
        <div className="kpi"><div className="kpi-label">Холд</div><div className="kpi-value">{hold} дн.</div></div>
        <div className="kpi"><div className="kpi-label">В холде</div><div className="kpi-value">{usdShort(pendingEarnings.s)}</div></div>
        <div className="kpi"><div className="kpi-label">Готово к выводу</div><div className="kpi-value">{usdShort(readyToPay)}</div></div>
      </div>

      <h2 className="h3">Заявки на вывод</h2>
      <div className="table-wrap mt-16">
        <table className="table">
          <thead><tr><th>ID</th><th>Партнёр</th><th>Сумма</th><th>Способ</th><th>Реквизиты</th><th>Дата</th><th>Действия</th></tr></thead>
          <tbody>
            {payouts.length === 0 && <tr><td colSpan={7} className="empty">Заявок нет.</td></tr>}
            {payouts.map((payout) => (
              <tr key={payout.id}>
                <td className="mono tiny">{payout.id}</td>
                <td><Link href={`/admin/users/${payout.user_id}`} className="lime">{payout.user_name}</Link><div className="tiny dim">{payout.user_email || "tg"}</div></td>
                <td className="lime">{usd(payout.amount_kop)}</td>
                <td>{payout.method}</td>
                <td className="tiny">{payout.destination}</td>
                <td className="tiny dim">{dateTimeEn(payout.created_at)}</td>
                <td>
                  <div className="row" style={{ gap: 4 }}>
                    <form action={payoutAction}>
                      <input type="hidden" name="payoutId" value={payout.id} /><input type="hidden" name="action" value="paid" />
                      <button className="btn btn-sm btn-primary" type="submit">Выплачено</button>
                    </form>
                    <form action={payoutAction}>
                      <input type="hidden" name="payoutId" value={payout.id} /><input type="hidden" name="action" value="rejected" />
                      <button className="btn btn-sm btn-danger" type="submit">Отклонить</button>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tiny dim mt-8">После выплаты сохрани чек/хеш в примечании заявки (через API/БД) — текущая версия отмечает статус.</p>

      <div className="settings-grid mt-24">
        <div className="panel">
          <div className="panel-head"><h2 className="h3" style={{ fontSize: 16 }}>Топ партнёров</h2></div>
          <div className="panel-body stack" style={{ maxHeight: 380, overflow: "auto" }}>
            {top.length === 0 && <span className="tiny dim">Пока нет.</span>}
            {top.map((row) => (
              <div className="between" key={row.ref_code}>
                <span className="tiny">{row.name} <span className="mono dim">{row.ref_code}</span></span>
                <span className="tiny lime">{usdShort(row.total)} · {row.people} чел.</span>
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><h2 className="h3" style={{ fontSize: 16 }}>Начисления</h2><Link href="/legal/partners" className="tiny lime">Правила</Link></div>
          <div className="panel-body stack" style={{ maxHeight: 380, overflow: "auto" }}>
            {earnings.length === 0 && <span className="tiny dim">Пока нет.</span>}
            {earnings.map((earning) => (
              <div className="between" key={earning.id}>
                <span className="tiny">{earning.user_name} · L{earning.level} · {String(earning.rate)}%</span>
                <span className="tiny"><span className={earning.status === "approved" ? "lime" : "dim"}>{usd(earning.amount_kop)}</span> · {earning.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
