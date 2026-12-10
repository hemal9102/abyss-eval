import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getDb, initDb } from "@shared/db";
import { dateTimeEn, money, usd, usdShort } from "@shared/money";
import { invoiceAction } from "../actions";
import type { Invoice } from "@shared/types";

export const dynamic = "force-dynamic";

export default async function AdminInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; saved?: string }>;
}) {
  await requireAdmin();
  await initDb();
  const params = await searchParams;
  const q = (params.q || "").trim().slice(0, 80);
  const status = ["pending", "underpaid", "expired", "paid", "refunded", "rejected"].includes(params.status || "") ? params.status! : "all";
  let where = "1=1";
  const args: string[] = [];
  if (q) {
    where += " AND (i.id LIKE ? OR i.external_id LIKE ? OR u.email LIKE ?)";
    args.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (status !== "all") {
    where += " AND i.status = ?";
    args.push(status);
  }
  const rows = (await getDb()
    .prepare(
      `SELECT i.*, u.name AS user_name, u.email AS user_email FROM invoices i JOIN users u ON u.id = i.user_id
       WHERE ${where} ORDER BY i.created_at DESC LIMIT 200`
    )
    .all(...args)) as (Invoice & { user_name: string; user_email: string | null })[];
  const pending = await getDb().prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount_kop),0) AS s FROM invoices WHERE status = 'pending'").get() as { n: number; s: number };
  const paid30 = ((await getDb().prepare("SELECT COALESCE(SUM(amount_kop),0) AS s FROM invoices WHERE status = 'paid' AND paid_at > ?").get(new Date(Date.now() - 30 * 86400000).toISOString())) as { s: number }).s;

  return (
    <>
      <div className="admin-head">
        <div><span className="eyebrow">деньги</span><h1>Счета</h1></div>
        <div className="row"><span className="badge badge-warn">{pending.n} ждут · {usd(pending.s)}</span><span className="badge badge-ok">{usdShort(paid30)} за 30 дн.</span></div>
      </div>
      {params.saved && <div className="form-ok mb-16">Готово.</div>}
      <form className="row mb-16" method="get">
        <input className="input" name="q" defaultValue={q} placeholder="номер счёта или email" style={{ maxWidth: 320 }} />
        <select className="select" name="status" defaultValue={status} style={{ maxWidth: 160 }}>
          <option value="all">Все</option><option value="pending">Ждут</option><option value="underpaid">Недоплата</option><option value="expired">Истекли</option><option value="paid">Оплачены</option><option value="refunded">Возвраты</option><option value="rejected">Отклонены</option>
        </select>
        <button className="btn btn-sm">Фильтр</button>
      </form>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Счёт</th><th>Человек</th><th>Тариф</th><th>Сумма</th><th>Способ</th><th>Статус</th><th>Создан</th><th>Действия</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="empty">Пусто.</td></tr>}
            {rows.map((invoice) => (
              <tr key={invoice.id}>
                <td className="mono tiny">{invoice.id}{invoice.external_id && <div className="tiny dim">{invoice.external_id}</div>}</td>
                <td><Link href={`/admin/users/${invoice.user_id}`} className="lime">{invoice.user_name}</Link><div className="tiny dim">{invoice.user_email || "tg"}</div></td>
                <td>{invoice.plan} <span className="tiny dim">{invoice.credits} кр.</span></td>
                <td>{money(invoice.amount_minor || invoice.amount_kop, invoice.currency)}</td>
                <td className="tiny">{invoice.provider}</td>
                <td><span className={`badge ${invoice.status === "paid" ? "badge-ok" : ["pending", "underpaid"].includes(invoice.status) ? "badge-warn" : ""}`}>{invoice.status}</span></td>
                <td className="tiny dim">{dateTimeEn(invoice.created_at)}</td>
                <td>
                  {["pending", "underpaid", "expired"].includes(invoice.status) && (
                    <form action={invoiceAction} className="row" style={{ gap: 4 }}>
                      <input type="hidden" name="invoiceId" value={invoice.id} />
                      <button className="btn btn-sm btn-primary" type="submit" name="action" value="paid">Оплачен</button>
                      <button className="btn btn-sm btn-ghost" type="submit" name="action" value="cancel">Отменить</button>
                    </form>
                  )}
                  {invoice.status === "paid" && (
                    <form action={invoiceAction} className="row" style={{ gap: 4 }}>
                      <input type="hidden" name="invoiceId" value={invoice.id} />
                      <input className="input" name="note" placeholder="причина" style={{ maxWidth: 140 }} />
                      <button className="btn btn-sm btn-danger" type="submit" name="action" value="refund">Возврат</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tiny dim mt-16">Перед подтверждением проверь перевод: номер счёта в комментарии и сумму. Возврат снимает кредиты и отменяет начисления.</p>
    </>
  );
}
