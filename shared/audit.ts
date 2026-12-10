import "server-only";
import { getDb, initDb, randomId } from "./db";

export async function audit(
  action: string,
  options: { userId?: string | null; entity?: string; entityId?: string | null; meta?: unknown; ip?: string } = {}
): Promise<void> {
  await initDb();
  getDb()
    .prepare("INSERT INTO audit_log (id, user_id, action, entity, entity_id, meta, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(
      "aud_" + randomId(14),
      options.userId ?? null,
      action,
      options.entity ?? null,
      options.entityId ?? null,
      options.meta ? JSON.stringify(options.meta) : null,
      options.ip ?? null,
      new Date().toISOString()
    );
}
