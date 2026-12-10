import "server-only";
import { getDb, initDb } from "./db";

export async function recentEvents(limit = 100) {
  await initDb();
  return await getDb()
    .prepare(
      "SELECT e.*, i.status AS invoice_status, u.email FROM payment_events e LEFT JOIN invoices i ON i.id = e.invoice_id LEFT JOIN users u ON u.id = i.user_id ORDER BY e.created_at DESC LIMIT ?"
    )
    .all(limit);
}

export async function failedEvents(days = 7) {
  await initDb();
  return await getDb()
    .prepare(
      "SELECT * FROM payment_events WHERE (signature_ok = 0 OR status IN ('underpaid','expired','failed')) AND created_at::timestamptz >= now() - (? || ' days')::interval ORDER BY created_at DESC LIMIT 200"
    )
    .all(String(days));
}
