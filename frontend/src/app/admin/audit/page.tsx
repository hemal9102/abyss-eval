import { requireAdmin } from "@/lib/auth";
import { getDb, initDb } from "@shared/db";
import { dateTimeEn } from "@shared/money";

export const dynamic = "force-dynamic";

export default async function AdminAuditPage() {
  await requireAdmin();
  await initDb();
  const rows = (await getDb()
    .prepare(
      `SELECT a.*, u.email, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
       ORDER BY a.created_at DESC LIMIT 300`
    )
    .all()) as {
    id: string;
    action: string;
    entity: string | null;
    entity_id: string | null;
    meta: string | null;
    ip: string | null;
    created_at: string;
    email: string | null;
    user_name: string | null;
  }[];

  return (
    <>
      <div className="admin-head">
        <div><span className="eyebrow">наблюдаемость</span><h1>Журнал</h1></div>
        <span className="badge">последние 300</span>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Время</th><th>Действие</th><th>Кто</th><th>Объект</th><th>Мета</th><th>IP</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="empty">Журнал пуст.</td></tr>}
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="tiny dim">{dateTimeEn(row.created_at)}</td>
                <td className="mono tiny">{row.action}</td>
                <td className="tiny">{row.user_name || row.email || "system"}</td>
                <td className="mono tiny">{row.entity} {row.entity_id}</td>
                <td className="tiny dim" style={{ whiteSpace: "normal", maxWidth: 380 }}>{row.meta}</td>
                <td className="tiny dim">{row.ip}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
