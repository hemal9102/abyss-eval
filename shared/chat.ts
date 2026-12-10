import "server-only";
import { getDb, initDb } from "./db";
import type { Chat, Message } from "./types";

export async function getUserChats(userId: string, days = 30, limit = 40): Promise<Chat[]> {
  await initDb();
  const cutoff = new Date(Date.now() - Math.max(1, days) * 86_400_000).toISOString();
  return (await getDb()
    .prepare("SELECT * FROM chats WHERE user_id = ? AND updated_at > ? ORDER BY updated_at DESC LIMIT ?")
    .all(userId, cutoff, limit)) as Chat[];
}

export async function getOwnedChat(chatId: string, userId: string): Promise<Chat | null> {
  await initDb();
  const chat = await getDb().prepare("SELECT * FROM chats WHERE id = ? AND user_id = ?").get(chatId, userId) as Chat | undefined;
  return chat ?? null;
}

export async function getMessages(chatId: string): Promise<Message[]> {
  await initDb();
  return await getDb().prepare("SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at ASC").all(chatId) as Message[];
}

export async function getMessageForShare(messageId: string, userId: string): Promise<Message | null> {
  const row = (await getDb()
    .prepare(
      `SELECT m.* FROM messages m JOIN chats c ON c.id = m.chat_id
       WHERE m.id = ? AND c.user_id = ?`
    )
    .get(messageId, userId)) as Message | undefined;
  return row ?? null;
}

export async function getPublicShare(token: string): Promise<{ message: Message; ownerName: string; ownerRef: string; chatTitle: string } | null> {
  await initDb();
  const row = (await getDb()
    .prepare(
      `SELECT m.*, u.name AS owner_name, u.ref_code AS owner_ref, c.title AS chat_title
       FROM share_tokens s JOIN messages m ON m.id = s.message_id
       JOIN chats c ON c.id = m.chat_id JOIN users u ON u.id = c.user_id
       WHERE s.token = ? LIMIT 1`
    )
    .get(token)) as (Message & { owner_name: string; owner_ref: string; chat_title: string }) | undefined;
  if (!row) return null;
  await getDb().prepare("UPDATE share_tokens SET views = views + 1 WHERE token = ?").run(token);
  return { message: row, ownerName: row.owner_name, ownerRef: row.owner_ref, chatTitle: row.chat_title };
}

export async function deleteChat(chatId: string, userId: string): Promise<void> {
  await initDb();
  await getDb().prepare("DELETE FROM chats WHERE id = ? AND user_id = ?").run(chatId, userId);
}

export async function renameChat(chatId: string, userId: string, title: string): Promise<void> {
  await initDb();
  await getDb().prepare("UPDATE chats SET title = ? WHERE id = ? AND user_id = ?").run(title.slice(0, 80), chatId, userId);
}
