import "server-only";
import { redirect } from "next/navigation";
import { consumeMagicToken, createSession } from "@/lib/auth";
import { initDb } from "@shared/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await initDb();
  const token = new URL(req.url).searchParams.get("token") || "";
  const user = token ? await consumeMagicToken(token) : null;
  if (!user) redirect("/login?error=link");
  await createSession(user.id);
  redirect("/app");
}
