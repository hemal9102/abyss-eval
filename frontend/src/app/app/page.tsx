import { requireUser } from "@/lib/auth";
import { getDb } from "@shared/db";
import { Chat } from "@/components/Chat";
import { PLANS, planModelAllowed } from "@shared/plans";
import { tokenQuota } from "@shared/quota";
import { getSetting } from "@shared/settings";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-dynamic";

export default async function NewChatPage() {
  const user = await requireUser();
  const presetRows = await getDb().prepare("SELECT id, title, description, emoji FROM presets WHERE active = 1 ORDER BY sort").all() as {
    id: string;
    title: string;
    description: string;
    emoji: string;
  }[];
  const presets = presetRows.map((p) => ({ ...p }));
  const plan = PLANS[user.plan as keyof typeof PLANS] || PLANS.free;
  const quota = await tokenQuota(user);
  const appUrl = (await getSetting("app_url")) || BRAND.url;
  return (
    <div className="app-content chat-page">
      <Chat
        chatId={null}
        chatTitle=""
        initialMessages={[]}
        initialPreset="dark"
        initialModel={planModelAllowed(user.plan as never) ? "pro" : "flash"}
        presets={presets}
        canPro={planModelAllowed(user.plan as never) || user.role === "admin"}
        balance={user.credits_milli}
        planName={user.role === "admin" ? "Owner" : plan.name}
        planTotal={user.role === "admin" ? 100000 : user.plan === "free" ? 150 : plan.credits}
        tokenLimit={quota.unlimited ? 0 : quota.limit}
        tokenUsed={quota.used}
        intent={user.intent === "partner" ? "partner" : "user"}
        partnerLink={user.intent === "partner" ? `${appUrl.replace(/\/$/, "")}/r/${user.ref_code}` : ""}
      />
    </div>
  );
}
