import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getDb, initDb } from "@shared/db";
import { dateEn, usd } from "@shared/money";
import { getPartner, partnerFlags, partnerStats } from "@shared/partners";
import { partnerProfileAction, partnerResolveAction, partnerStatusAction } from "../../actions";

export const dynamic = "force-dynamic";

export default async function AdminPartnerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  await requireAdmin();
  await initDb();
  const { id } = await params;
  const query = await searchParams;
  const user = await getDb().prepare("SELECT * FROM users WHERE id = ?").get(id) as
    | { id: string; name: string; email: string | null; ref_code: string; lang: string; created_at: string; signup_ip: string | null }
    | undefined;
  if (!user) notFound();
  const partner = await getPartner(id);
  const stats = await partnerStats(id);
  const flags = await partnerFlags(id);
  const postbacks = await getDb().prepare("SELECT * FROM postback_deliveries WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").all(id) as Record<string, unknown>[];
  const earnings = await getDb().prepare("SELECT * FROM referral_earnings WHERE user_id = ? ORDER BY created_at DESC LIMIT 30").all(id) as Record<string, unknown>[];
  const payouts = await getDb().prepare("SELECT * FROM payouts WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").all(id) as Record<string, unknown>[];

  return (
    <>
      <div className="admin-head">
        <div>
          <span className="eyebrow">партнёр</span>
          <h1>{user.name}</h1>
          <p className="small dim">{user.email || "telegram"} · code {user.ref_code} · с {dateEn(user.created_at)}</p>
        </div>
        <div className="row">
          <span className={`badge ${partner.status === "active" ? "badge-ok" : "badge-warn"}`}>{partner.status}</span>
          <Link href="/admin/partners" className="btn btn-sm btn-ghost">Назад</Link>
        </div>
      </div>
      {query.saved && <div className="form-ok mb-16">Сохранено.</div>}
      <div className="kpi-grid mb-16">
        <div className="kpi"><div className="kpi-label">Клики</div><div className="kpi-value">{stats.clicks}</div></div>
        <div className="kpi"><div className="kpi-label">Регистрации</div><div className="kpi-value">{stats.invited}</div></div>
        <div className="kpi"><div className="kpi-label">Оплаты</div><div className="kpi-value">{stats.paying}</div></div>
        <div className="kpi"><div className="kpi-label">Конверсия</div><div className="kpi-value">{stats.conversion.toFixed(1)}%</div></div>
      </div>

      <div className="row mb-16">
        {(["active", "paused", "new", "rejected"] as const).map((status) => (
          <form action={partnerStatusAction} key={status}>
            <input type="hidden" name="userId" value={id} />
            <input type="hidden" name="status" value={status} />
            <button type="submit" className={`btn btn-sm ${partner.status === status ? "btn-primary" : "btn-outline"}`}>{status}</button>
          </form>
        ))}
        {flags.length > 0 && (
          <form action={partnerResolveAction}>
            <input type="hidden" name="userId" value={id} />
            <button type="submit" className="btn btn-sm btn-ghost">Снять флаги</button>
          </form>
        )}
      </div>

      {flags.length > 0 && (
        <div className="card-soft mb-16">
          <b className="small">Флаги</b>
          <ul className="small muted mt-8">
            {flags.map((flag) => <li key={String(flag.id)}>{String(flag.kind)} · {String(flag.severity)} · <span className="mono tiny">{String(flag.meta || "")}</span></li>)}
          </ul>
        </div>
      )}

      <div className="grid-2">
        <div className="card">
          <h2 className="h3">Профиль и ставки</h2>
          <form action={partnerProfileAction} className="stack mt-16">
            <input type="hidden" name="userId" value={id} />
            <label className="field"><span>Сайт/канал</span><input className="input" name="site" defaultValue={partner.site || ""} /></label>
            <label className="field"><span>Аудитория</span><textarea className="textarea" name="audience" defaultValue={partner.audience || ""} /></label>
            <label className="field"><span>Заметка админа</span><textarea className="textarea" name="notes" defaultValue={partner.notes || ""} /></label>
            <label className="field"><span>Postback URL</span><input className="input" name="postback_url" defaultValue={partner.postback_url || ""} /></label>
            <div className="grid-2">
              <label className="field"><span>Ставка L1, %</span><input className="input" type="number" name="first_rate" defaultValue={partner.first_rate ?? 5} /></label>
              <label className="field"><span>Ставка L1 при продлении, %</span><input className="input" type="number" name="recurring_rate" defaultValue={partner.recurring_rate ?? 5} /></label>
              <label className="field"><span>Лимит L1, месяцев</span><input className="input" type="number" name="recurring_months" defaultValue={partner.recurring_months ?? 999} /></label>
              <label className="field"><span>Ставка L2, %</span><input className="input" type="number" name="l2_rate" defaultValue={partner.l2_rate ?? 5} /></label>
              <label className="field"><span>Лимит L2, месяцев</span><input className="input" type="number" name="l2_months" defaultValue={partner.l2_months ?? 999} /></label>
            </div>
            <button type="submit" className="btn btn-primary">Сохранить</button>
          </form>
        </div>

        <div className="stack">
          <div className="card">
            <h2 className="h3">Начисления</h2>
            <div className="table-wrap mt-16">
              <table className="table"><thead><tr><th>Дата</th><th>L</th><th>%</th><th>Сумма</th><th>Статус</th></tr></thead>
                <tbody>{earnings.length === 0 && <tr><td colSpan={5} className="empty">Нет.</td></tr>}
                  {earnings.map((e) => <tr key={String(e.id)}><td className="tiny dim">{dateEn(String(e.created_at))}</td><td>{String(e.level)}</td><td>{String(e.rate)}</td><td className="lime">{usd(Number(e.amount_kop))}</td><td>{String(e.status)}</td></tr>)}
                </tbody>
              </table>
            </div>
          </div>
          <div className="card">
            <h2 className="h3">Postbacks</h2>
            <div className="table-wrap mt-16">
              <table className="table"><thead><tr><th>Дата</th><th>Событие</th><th>Код</th><th>OK</th></tr></thead>
                <tbody>{postbacks.length === 0 && <tr><td colSpan={4} className="empty">Нет.</td></tr>}
                  {postbacks.map((p) => <tr key={String(p.id)}><td className="tiny dim">{dateEn(String(p.created_at))}</td><td className="tiny">{String(p.event)}</td><td>{String(p.status_code || "—")}</td><td>{Number(p.ok) ? "✓" : "✕"}</td></tr>)}
                </tbody>
              </table>
            </div>
          </div>
          <div className="card">
            <h2 className="h3">Выплаты</h2>
            <ul className="small mt-8">
              {payouts.length === 0 && <li className="dim">Нет.</li>}
              {payouts.map((p) => <li key={String(p.id)}>{usd(Number(p.amount_kop))} · {String(p.method)} · {String(p.status)} · <span className="mono tiny">{String(p.destination)}</span></li>)}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}
