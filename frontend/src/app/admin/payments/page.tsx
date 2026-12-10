import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { initDb } from "@shared/db";
import { dateTimeEn, usd } from "@shared/money";
import { failedEvents as failures, recentEvents as recent } from "@shared/payments";

export const dynamic = "force-dynamic";

export default async function AdminPaymentsPage() {
  await requireAdmin();
  await initDb();
  const events = await recent(200);
  const bad = await failures(14);

  return (
    <>
      <div className="admin-head">
        <div><span className="eyebrow">деньги</span><h1>Платежи</h1></div>
        <div className="row">
          <span className={`badge ${bad.length ? "badge-warn" : "badge-ok"}`}>{bad.length} инцидентов</span>
          <a href="/api/admin/payments/export" className="btn btn-sm btn-outline">CSV за 30 дней</a>
        </div>
      </div>
      <div className="alert mb-16">Журнал вебхуков и чек-аутов. Красные события — неверная подпись, недоплата или истёкший счёт. Сначала проверь инвойс, потом выдавай вручную.</div>

      <h2 className="h3">Инциденты (14 дней)</h2>
      <div className="table-wrap mt-16">
        <table className="table">
          <thead><tr><th>Дата</th><th>Инвойс</th><th>Провайдер</th><th>Событие</th><th>Статус</th><th>Подпись</th></tr></thead>
          <tbody>
            {bad.length === 0 && <tr><td colSpan={6} className="empty">Чисто.</td></tr>}
            {bad.map((event) => (
              <tr key={String(event.id)}>
                <td className="tiny dim">{dateTimeEn(String(event.created_at))}</td>
                <td className="mono tiny">{String(event.invoice_id || "—")}</td>
                <td>{String(event.provider)}</td>
                <td className="small">{String(event.kind)}</td>
                <td>{String(event.status || "—")}</td>
                <td>{Number(event.signature_ok) ? "ok" : "BAD"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="h3 mt-24">Журнал</h2>
      <div className="table-wrap mt-16">
        <table className="table">
          <thead><tr><th>Дата</th><th>Инвойс</th><th>Email</th><th>Провайдер</th><th>Событие</th><th>Сумма</th><th>Статус</th></tr></thead>
          <tbody>
            {events.length === 0 && <tr><td colSpan={7} className="empty">Пока пусто.</td></tr>}
            {events.map((event) => (
              <tr key={String(event.id)}>
                <td className="tiny dim">{dateTimeEn(String(event.created_at))}</td>
                <td className="mono tiny"><Link href={`/admin/invoices?invoice=${String(event.invoice_id || "")}`}>{String(event.invoice_id || "—")}</Link></td>
                <td className="tiny">{String(event.email || "—")}</td>
                <td>{String(event.provider)}</td>
                <td className="small">{String(event.kind)}</td>
                <td>{event.amount_minor ? usd(Number(event.amount_minor)) : "—"}</td>
                <td>{String(event.status || "—")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
