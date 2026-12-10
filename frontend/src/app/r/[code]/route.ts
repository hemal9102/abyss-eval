import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, initDb, randomId } from "@shared/db";
import { getNumber } from "@shared/settings";

export const runtime = "nodejs";

export async function GET(req: Request, context: { params: Promise<{ code: string }> }) {
  await initDb();
  const { code } = await context.params;
  let decoded = code;
  try {
    decoded = decodeURIComponent(code);
  } catch {}
  const clean = decoded.trim().toUpperCase().slice(0, 16);
  if (clean) {
    const url = new URL(req.url);
    const utm = {
      source: (url.searchParams.get("utm_source") || "").slice(0, 80),
      medium: (url.searchParams.get("utm_medium") || "").slice(0, 80),
      campaign: (url.searchParams.get("utm_campaign") || "").slice(0, 80),
    };
    const jar = await cookies();
    jar.set("abyss_ref", clean, {
      httpOnly: false,
      sameSite: "lax",
      path: "/",
      maxAge: Math.max(1, await getNumber("ref_cookie_days")) * 86_400,
    });
    for (const [key, value] of Object.entries(utm)) {
      if (value) jar.set(`abyss_utm_${key}`, value, { httpOnly: false, sameSite: "lax", path: "/", maxAge: 60 * 86_400 });
    }
    const exists = await getDb().prepare("SELECT 1 FROM users WHERE ref_code = ?").get(clean);
    if (exists) {
      await getDb()
        .prepare(
          "INSERT INTO referral_clicks (id, code, ip, ua, referrer, utm_source, utm_medium, utm_campaign, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .run(
          "clk_" + randomId(14),
          clean,
          (req.headers.get("x-forwarded-for") || "").split(",")[0].trim().slice(0, 64),
          (req.headers.get("user-agent") || "").slice(0, 300),
          (req.headers.get("referer") || "").slice(0, 300),
          utm.source,
          utm.medium,
          utm.campaign,
          new Date().toISOString()
        );
    }
  }
  redirect(`/register?ref=${encodeURIComponent(clean)}&intent=partner`);
}
