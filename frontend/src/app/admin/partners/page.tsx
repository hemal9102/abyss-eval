import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getDb, initDb } from "@shared/db";
import { usd } from "@shared/money";
import { dateEn } from "@shared/money";
import type { Partner } from "@shared/partners";

export const dynamic = "force-dynamic";

export default async function AdminPartnersPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireAdmin();
  await initDb();
  await searchParams;
  const rows = (await getDb()
    .prepare(
      `SELECT p.*, u.name, u.email, u.ref_code,
        (SELECT COUNT(*) FROM referral_clicks c WHERE c.code = u.ref_code) AS clicks,
        (SELECT COUNT(*) FROM users b WHERE b.referred_by = p.user_id) AS invited,
        (SELECT COUNT(*) FROM users b WHERE b.referred_by = p.user_id AND b.first_paid_at IS NOT NULL) AS paying,
        (SELECT COALESCE(SUM(amount_kop),0) FROM referral_earnings e WHERE e.user_id = p.user_id AND e.status != 'clawback') AS earned,
        (SELECT COUNT(*) FROM partner_flags f WHERE f.user_id = p.user_id AND f.resolved = 0) AS flags
       FROM partners p JOIN users u ON u.id = p.user_id
       ORDER BY CASE p.status WHEN 'new' THEN 0 WHEN 'active' THEN 1 WHEN 'paused' THEN 2 ELSE 3 END, p.created_at DESC
       LIMIT 200`
    )
    .all()) as (Partner & {
    name: string;
    email: string | null;
    ref_code: string;
    clicks: number;
    invited: number;
    paying: number;
    earned: number;
    flags: number;
  })[];

  const counts = {
    new: rows.filter((r) => r.status === "new").length,
    active: rows.filter((r) => r.status === "active").length,
    paused: rows.filter((r) => r.status === "paused").length,
    flagged: rows.filter((r) => Number(r.flags) > 0).length,
  };

  return (
    <>
      <div className="admin-head">
        <div><span className="eyebrow">сеть</span><h1>Партнёры</h1></div>
        <div className="row">
          <span className="badge badge-warn">{counts.new} на проверке</span>
          <span className="badge">{counts.active} активных</span>
          <span className="badge">{counts.flagged} с флагами</span>
        </div>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Партнёр</th><th>Статус</th><th>Клики</th><th>Регистрации</th><th>Оплаты</th><th>Начислено</th><th>Флаги</th><th>Создан</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={9} className="empty">Партнёров пока нет.</td></tr>}
            {rows.map((row) => (
              <tr key={row.user_id}>
                <td><Link href={`/admin/partners/${row.user_id}`} className="lime">{row.name}</Link><div className="tiny dim">{row.email || "telegram"} · {row.ref_code}</div></td>
                <td><span className={`badge ${row.status === "active" ? "badge-ok" : row.status === "new" ? "badge-warn" : ""}`}>{row.status}</span></td>
                <td>{row.clicks}</td>
                <td>{row.invited}</td>
                <td>{row.paying}</td>
                <td className="lime">{usd(row.earned)}</td>
                <td>{Number(row.flags) > 0 ? <span className="badge badge-warn">{row.flags}</span> : "—"}</td>
                <td className="tiny dim">{dateEn(row.created_at)}</td>
                <td><Link href={`/admin/partners/${row.user_id}`} className="tiny lime">открыть</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
