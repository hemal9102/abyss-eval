import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getDb, initDb } from "@shared/db";
import { credits, dateEn, dateTimeEn, usd, usdShort } from "@shared/money";
import { resetPasswordAction, revokeSessionsAction, updateUserAction } from "../../actions";
import type { Invoice, User } from "@shared/types";

export const dynamic = "force-dynamic";

export default async function AdminUserPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  await requireAdmin();
  await initDb();
  const { id } = await params;
  const query = await searchParams;
  const db = getDb();
  const user = await db.prepare("SELECT * FROM users WHERE id = ?").get(id) as User | undefined;
  if (!user) notFound();
  const spent = (await db.prepare("SELECT COALESCE(SUM(amount_kop),0) AS s FROM invoices WHERE user_id = ? AND status = 'paid'").get(id) as { s: number }).s;
  const requests = (await db.prepare("SELECT COUNT(*) AS n FROM usage_logs WHERE user_id = ?").get(id) as { n: number }).n;
  const cost = (await db.prepare("SELECT COALESCE(SUM(cost_micros),0) AS s FROM usage_logs WHERE user_id = ?").get(id) as { s: number }).s / 10_000;
  const invited = (await db.prepare("SELECT COUNT(*) AS n FROM users WHERE referred_by = ?").get(id) as { n: number }).n;
  const earned = (await db.prepare("SELECT COALESCE(SUM(amount_kop),0) AS s FROM referral_earnings WHERE user_id = ? AND status != 'clawback'").get(id) as { s: number }).s;
  const invoices = await db.prepare("SELECT * FROM invoices WHERE user_id = ? ORDER BY created_at DESC LIMIT 15").all(id) as Invoice[];
  const referred = await db.prepare("SELECT id, name, email, created_at, first_paid_at FROM users WHERE referred_by = ? LIMIT 20").all(id) as {
    id: string;
    name: string;
    email: string | null;
    created_at: string;
    first_paid_at: string | null;
  }[];
  const usage = await db.prepare("SELECT model, prompt_tokens, completion_tokens, cost_micros, created_at FROM usage_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 15").all(id) as {
    model: string;
    prompt_tokens: number;
    completion_tokens: number;
    cost_micros: number;
    created_at: string;
  }[];

  return (
    <>
      <div className="admin-head">
        <div>
          <Link href="/admin/users" className="tiny dim">← Люди</Link>
          <h1>{user.name}</h1>
          <div className="row mt-8">
            <span className={`badge ${user.status === "banned" ? "badge-danger" : "badge-ok"}`}>{user.status}</span>
            <span className="badge">{user.role}</span>
            <span className="badge">{user.plan}</span>
            <span className="mono tiny dim">{user.id}</span>
          </div>
        </div>
        <Link href="/app" className="btn btn-sm btn-outline">Открыть приложение</Link>
      </div>
      {query.saved && <div className="form-ok mb-16">Сохранено: {query.saved}</div>}
      {query.error && <div className="form-error mb-16">Ошибка: {query.error}</div>}

      <div className="kpi-grid">
        <div className="kpi"><div className="kpi-label">Оплатил</div><div className="kpi-value">{usdShort(spent)}</div></div>
        <div className="kpi"><div className="kpi-label">Кредиты</div><div className="kpi-value">{credits(user.credits_milli)}</div></div>
        <div className="kpi"><div className="kpi-label">Себестоимость</div><div className="kpi-value">{usdShort(cost)}</div></div>
        <div className="kpi"><div className="kpi-label">Пригласил / заработал</div><div className="kpi-value">{invited} / {usdShort(earned)}</div></div>
      </div>

      <div className="settings-grid mt-24">
        <div className="panel">
          <div className="panel-head"><h2 className="h3" style={{ fontSize: 16 }}>Доступ</h2></div>
          <div className="panel-body">
            <form action={updateUserAction} className="stack">
              <input type="hidden" name="userId" value={user.id} />
              <label className="field"><span>Тариф</span>
                <select className="select" name="plan" defaultValue={user.plan}>
                  <option value="free">free</option>
                  <option value="shadow">shadow</option>
                  <option value="abyss">abyss</option>
                  <option value="team">team</option>
                  <option value="enterprise">enterprise</option>
                </select>
              </label>
              <label className="field"><span>Текущая подписка до</span><input className="input" readOnly value={user.plan_until ? dateTimeEn(user.plan_until) : "—"} /></label>
              <label className="field"><span>Точная дата окончания</span><input className="input" name="planUntil" type="datetime-local" defaultValue={user.plan_until ? user.plan_until.slice(0, 16) : ""} /></label>
              <label className="field"><span>Или продлить на дней</span><input className="input" name="days" type="number" min={0} max={3650} defaultValue={30} /></label>
              <label className="field"><span>Начислить кредитов</span><input className="input" name="credits" type="number" min={0} max={1000000} defaultValue={0} /></label>
              <div className="grid-2">
                <label className="field"><span>Статус</span>
                  <select className="select" name="status" defaultValue={user.status}>
                    <option value="active">active</option>
                    <option value="banned">banned</option>
                  </select>
                </label>
                <label className="field"><span>Роль</span>
                  <select className="select" name="role" defaultValue={user.role}>
                    <option value="user">user</option>
                    <option value="admin">admin</option>
                  </select>
                </label>
              </div>
              <button className="btn btn-primary" type="submit">Применить</button>
            </form>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head"><h2 className="h3" style={{ fontSize: 16 }}>Безопасность</h2></div>
          <div className="panel-body stack">
            <form action={resetPasswordAction} className="stack">
              <input type="hidden" name="userId" value={user.id} />
              <label className="field"><span>Новый пароль</span><input className="input" name="password" minLength={8} required /></label>
              <button className="btn btn-outline" type="submit">Сбросить пароль</button>
            </form>
            <form action={revokeSessionsAction}>
              <input type="hidden" name="userId" value={user.id} />
              <button className="btn btn-ghost btn-sm" type="submit">Разлогинить все сессии</button>
            </form>
            <hr />
            <div className="tiny dim">
              <p>Email: {user.email || "—"}</p>
              <p>Telegram: {user.telegram_id || "—"} {user.telegram_username ? `@${user.telegram_username}` : ""}</p>
              <p>IP регистрации: {user.signup_ip || "—"}</p>
              <p>UA: {user.ua || "—"}</p>
              <p>Реф-код: {user.ref_code}</p>
              <p>Пригласил: {user.referred_by || "—"}</p>
              <p>Первый платёж: {dateTimeEn(user.first_paid_at)}</p>
              <p>Последний визит: {dateTimeEn(user.last_seen_at)}</p>
              <p>Создан: {dateTimeEn(user.created_at)}</p>
            </div>
          </div>
        </div>
      </div>

      <h2 className="h3 mt-40">Счета</h2>
      <div className="table-wrap mt-16">
        <table className="table">
          <thead><tr><th>ID</th><th>Тариф</th><th>Сумма</th><th>Статус</th><th>Дата</th><th>Провайдер</th></tr></thead>
          <tbody>
            {invoices.length === 0 && <tr><td colSpan={6} className="empty">Нет счетов.</td></tr>}
            {invoices.map((invoice) => (
              <tr key={invoice.id}>
                <td><Link href={`/admin/invoices?q=${invoice.id}`} className="mono tiny lime">{invoice.id}</Link></td>
                <td>{invoice.plan}</td><td>{usd(invoice.amount_kop)}</td>
                <td><span className={`badge ${invoice.status === "paid" ? "badge-ok" : ""}`}>{invoice.status}</span></td>
                <td className="tiny dim">{dateTimeEn(invoice.created_at)}</td><td className="tiny">{invoice.provider}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="settings-grid mt-24">
        <div className="panel">
          <div className="panel-head"><h2 className="h3" style={{ fontSize: 16 }}>Приглашённые</h2></div>
          <div className="panel-body stack">
            {referred.length === 0 && <span className="tiny dim">Никого.</span>}
            {referred.map((row) => (
              <div className="between" key={row.id}>
                <Link href={`/admin/users/${row.id}`} className="tiny lime">{row.name} · {row.email || "tg"}</Link>
                <span className="tiny dim">{dateEn(row.created_at)} · {row.first_paid_at ? "платит" : "не платил"}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><h2 className="h3" style={{ fontSize: 16 }}>Расход токенов</h2><span className="badge">{requests} запросов</span></div>
          <div className="panel-body stack" style={{ maxHeight: 320, overflow: "auto" }}>
            {usage.length === 0 && <span className="tiny dim">Нет запросов.</span>}
            {usage.map((row, i) => (
              <div className="between" key={i}>
                <span className="tiny">{row.model} · {row.prompt_tokens}+{row.completion_tokens} ток.</span>
                <span className="tiny dim">{usdShort(row.cost_micros / 10_000)} · {dateTimeEn(row.created_at)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
