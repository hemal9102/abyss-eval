import { requireAdmin } from "@/lib/auth";
import { getDb, initDb } from "@shared/db";
import { dateEn } from "@shared/money";
import { createCodeAction, deleteCodeAction } from "../actions";
import { getDb as _getDb } from "@shared/db";

export const dynamic = "force-dynamic";

export default async function AdminCodesPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireAdmin();
  await initDb();
  const params = await searchParams;
  const codes = (await getDb()
    .prepare(
      `SELECT c.*, u.name AS creator FROM redeem_codes c LEFT JOIN users u ON u.id = c.created_by
       ORDER BY c.created_at DESC LIMIT 200`
    )
    .all()) as {
    code: string;
    offer_id: string;
    max_uses: number;
    uses: number;
    days: number | null;
    credits: number | null;
    expires_at: string | null;
    note: string | null;
    creator: string | null;
    created_at: string;
  }[];
  const offers = ["shadow", "abyss", "team", "enterprise", "topup", "shadow_year", "abyss_year"];

  return (
    <>
      <div className="admin-head">
        <div><span className="eyebrow">доступ</span><h1>Коды</h1></div>
        <span className="badge">{codes.length} шт.</span>
      </div>
      {params.saved && <div className="form-ok mb-16">Готово.</div>}
      {params.error && <div className="form-error mb-16">Ошибка: {params.error}</div>}
      <div className="panel mb-24">
        <div className="panel-head"><h2 className="h3" style={{ fontSize: 16 }}>Создать код</h2><span className="tiny dim">DARKSTART уже создан</span></div>
        <div className="panel-body">
          <form action={createCodeAction} className="grid-4">
            <label className="field"><span>Тариф</span>
              <select className="select" name="offerId" defaultValue="shadow">
                {offers.map((id) => <option key={id} value={id}>{id}</option>)}
              </select>
            </label>
            <label className="field"><span>Свой код (необязательно)</span><input className="input mono" name="code" maxLength={24} placeholder="ABYSS-XXXX" /></label>
            <label className="field"><span>Использований</span><input className="input" name="maxUses" type="number" min={1} max={1000} defaultValue={1} /></label>
            <label className="field"><span>Живёт, дней</span><input className="input" name="ttlDays" type="number" min={0} max={365} placeholder="∞" /></label>
            <label className="field"><span>Дней доступа (пусто = тариф)</span><input className="input" name="days" type="number" min={0} /></label>
            <label className="field"><span>Кредитов (пусто = тариф)</span><input className="input" name="credits" type="number" min={0} /></label>
            <label className="field"><span>Заметка</span><input className="input" name="note" maxLength={100} placeholder="зачем" /></label>
            <div style={{ display: "flex", alignItems: "end" }}><button className="btn btn-primary btn-block" type="submit">Создать</button></div>
          </form>
        </div>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Код</th><th>Тариф</th><th>Исп.</th><th>Срок</th><th>Заметка</th><th>Кто</th><th>Создан</th><th /></tr></thead>
          <tbody>
            {codes.length === 0 && <tr><td colSpan={8} className="empty">Кодов нет.</td></tr>}
            {codes.map((code) => (
              <tr key={code.code}>
                <td className="mono lime">{code.code}</td>
                <td>{code.offer_id}{code.days ? ` · ${code.days} дн.` : ""}{code.credits ? ` · ${code.credits} кр.` : ""}</td>
                <td>{code.uses} / {code.max_uses}</td>
                <td className="tiny dim">{code.expires_at ? dateEn(code.expires_at) : "∞"}</td>
                <td className="tiny">{code.note || "—"}</td>
                <td className="tiny dim">{code.creator || "—"}</td>
                <td className="tiny dim">{dateEn(code.created_at)}</td>
                <td>
                  <form action={deleteCodeAction}>
                    <input type="hidden" name="code" value={code.code} />
                    <button className="btn btn-sm btn-ghost" type="submit">Удалить</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tiny dim mt-16">Коды одноразовые по умолчанию. DARKSTART — 500 использований по 7 дней «Тени» и 300 кредитов.</p>
    </>
  );
}
