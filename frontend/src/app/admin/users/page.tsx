import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getDb, initDb } from "@shared/db";
import { credits, dateEn, usd, usdShort } from "@shared/money";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  await requireAdmin();
  await initDb();
  const params = await searchParams;
  const q = (params.q || "").trim().slice(0, 100);
  const status = params.status === "banned" ? "banned" : params.status === "paying" ? "paying" : "all";
  let where = "1=1";
  const args: (string | number)[] = [];
  if (q) {
    where += " AND (email LIKE ? OR name LIKE ? OR id LIKE ? OR ref_code LIKE ?)";
    args.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (status === "banned") where += " AND status = 'banned'";
  if (status === "paying") where += " AND plan != 'free' AND plan_until > '" + new Date().toISOString() + "'";
  const rows = (await getDb()
    .prepare(
      `SELECT u.*,
        (SELECT COALESCE(SUM(amount_kop),0) FROM invoices WHERE user_id = u.id AND status = 'paid') AS spent,
        (SELECT COUNT(*) FROM usage_logs WHERE user_id = u.id) AS requests
       FROM users u WHERE ${where} ORDER BY u.created_at DESC LIMIT 100`
    )
    .all(...args)) as (Record<string, unknown> & {
    id: string;
    name: string;
    email: string | null;
    plan: string;
    credits_milli: number;
    spent: number;
    requests: number;
    status: string;
    role: string;
    created_at: string;
  })[];
  const totals = await getDb().prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number };
  const paying = (await getDb().prepare("SELECT COUNT(*) AS n FROM users WHERE plan != 'free' AND plan_until > ?").get(new Date().toISOString())) as { n: number };
  const banned = await getDb().prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'banned'").get() as { n: number };

  return (
    <>
      <div className="admin-head">
        <div>
          <span className="eyebrow">люди</span>
          <h1>Пользователи</h1>
        </div>
        <span className="badge">{totals.n} всего · {paying.n} платят · {banned.n} бан</span>
      </div>
      <form className="row mb-16" method="get">
        <input className="input" name="q" defaultValue={q} placeholder="email, имя, id, реф-код" style={{ maxWidth: 320 }} />
        <select className="select" name="status" defaultValue={status} style={{ maxWidth: 160 }}>
          <option value="all">Все</option>
          <option value="paying">Платящие</option>
          <option value="banned">Забаненные</option>
        </select>
        <button className="btn btn-sm" type="submit">Фильтр</button>
      </form>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Человек</th>
              <th>Тариф</th>
              <th>Подписка до</th>
              <th>Кредиты</th>
              <th>Оплатил</th>
              <th>Запросы</th>
              <th>Реф</th>
              <th>Статус</th>
              <th>Создан</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={9} className="empty">Никого не нашли.</td></tr>}
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <Link href={`/admin/users/${row.id}`} className="lime">{row.name}</Link>
                  <div className="tiny dim">{row.email || "tg"}{row.role === "admin" ? " · admin" : ""}</div>
                </td>
                <td>{row.plan}</td>
                <td className={row.plan_until && String(row.plan_until) < new Date().toISOString() ? "badge badge-danger" : "tiny"}>{row.plan_until ? dateEn(String(row.plan_until)) : "—"}</td>
                <td>{credits(row.credits_milli)}</td>
                <td>{usdShort(row.spent)}</td>
                <td>{row.requests}</td>
                <td className="mono tiny">{String(row.ref_code || "")}</td>
                <td><span className={`badge ${row.status === "banned" ? "badge-danger" : "badge-ok"}`}>{row.status}</span></td>
                <td className="tiny dim">{dateEn(row.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tiny dim mt-16">Показаны последние 100. Для точечной работы открой карточку.</p>
    </>
  );
}
