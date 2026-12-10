import { requireAdmin } from "@/lib/auth";
import { getDb, initDb } from "@shared/db";
import { dateTimeEn } from "@shared/money";
import { getSetting } from "@shared/settings";
import { flushNotificationsAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
  await requireAdmin();
  await initDb();
  const rows = await getDb().prepare("SELECT n.*, u.email FROM notifications n LEFT JOIN users u ON u.id = n.user_id ORDER BY n.created_at DESC LIMIT 200").all() as Record<string, unknown>[];
  const smtp = await getSetting("smtp_host");
  const bot = Boolean(process.env.BOT_TOKEN);

  return (
    <>
      <div className="admin-head">
        <div><span className="eyebrow">операции</span><h1>Уведомления</h1></div>
        <div className="row"><span className={`badge ${smtp ? "badge-ok" : "badge-warn"}`}>SMTP: {smtp ? "настроен" : "нет"}</span><span className={`badge ${bot ? "badge-ok" : ""}`}>бот: {bot ? "есть" : "нет"}</span></div>
      </div>
      <div className="alert mb-16">
        Письма и Telegram складываются в очередь. Без SMTP/BOT_TOKEN они остаются здесь и не теряются. «Отправить очередь» запускает SMTP и бота.
      </div>
      <form action={flushNotificationsAction} className="mb-16"><button className="btn btn-primary" type="submit">Отправить очередь</button></form>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Дата</th><th>Кому</th><th>Канал</th><th>Тема</th><th>Статус</th><th>Ошибка</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="empty">Очередь пуста.</td></tr>}
            {rows.map((row) => (
              <tr key={String(row.id)}>
                <td className="tiny dim">{dateTimeEn(String(row.created_at))}</td>
                <td className="tiny">{String(row.email || row.user_id || "—")}</td>
                <td>{String(row.channel)}</td>
                <td className="small">{String(row.subject)}</td>
                <td><span className={`badge ${row.status === "sent" ? "badge-ok" : row.status === "failed" ? "badge-warn" : ""}`}>{String(row.status)}</span></td>
                <td className="tiny danger">{String(row.error || "—")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
