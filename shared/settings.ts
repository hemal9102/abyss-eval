import "server-only";
import { getDb, initDb } from "./db";
import { DEFAULT_SETTINGS } from "./schema";

export async function getSetting(key: string): Promise<string> {
  await initDb();
  const row = await getDb().prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value ?? DEFAULT_SETTINGS[key] ?? "";
}

export async function getNumber(key: string): Promise<number> {
  const value = Number(await getSetting(key));
  return Number.isFinite(value) ? value : 0;
}

export async function getBool(key: string): Promise<boolean> {
  return (await getSetting(key)) === "1";
}

export async function setSetting(key: string, value: string): Promise<void> {
  await initDb();
  await getDb()
    .prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
    )
    .run(key, value, new Date().toISOString());
}

export async function getSettingsObject(keys: string[]): Promise<Record<string, string>> {
  await initDb();
  const out: Record<string, string> = {};
  for (const key of keys) out[key] = DEFAULT_SETTINGS[key] ?? "";
  if (!keys.length) return out;
  const placeholders = keys.map(() => "?").join(",");
  const rows = (await getDb().prepare(`SELECT key, value FROM settings WHERE key IN (${placeholders})`).all(...keys)) as {
    key: string;
    value: string;
  }[];
  for (const row of rows) out[row.key] = row.value;
  return out;
}
