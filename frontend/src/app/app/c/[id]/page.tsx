import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getMessages, getOwnedChat } from "@shared/chat";
import { getDb } from "@shared/db";
import { Chat } from "@/components/Chat";
import { PLANS, planModelAllowed } from "@shared/plans";
import { tokenQuota } from "@shared/quota";

export const dynamic = "force-dynamic";

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/app/c/${id}`);
  const chat = await getOwnedChat(id, user.id);
  if (!chat) notFound();
  const rows = await getMessages(id);
  const presetRows = await getDb().prepare("SELECT id, title, description, emoji FROM presets WHERE active = 1 ORDER BY sort").all() as {
    id: string;
    title: string;
    description: string;
    emoji: string;
  }[];
  const presets = presetRows.map((p) => ({ ...p }));
  const plan = PLANS[user.plan as keyof typeof PLANS] || PLANS.free;
  const canPro = planModelAllowed(user.plan as never) || user.role === "admin";
  const quota = await tokenQuota(user);
  const messages = rows
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({
      id: m.id,
      role: m.role as "user" | "assistant",
      content: m.content,
      reasoning: m.reasoning || undefined,
      done: true,
    }));

  return (
    <div className="app-content chat-page">
      <Chat
        key={chat.id}
        chatId={chat.id}
        chatTitle={chat.title}
        initialMessages={messages}
        initialPreset={chat.preset}
        initialModel={canPro && chat.model === "pro" ? "pro" : "flash"}
        presets={presets}
        canPro={canPro}
        balance={user.credits_milli}
        planName={user.role === "admin" ? "Owner" : plan.name}
        planTotal={user.role === "admin" ? 100000 : user.plan === "free" ? 150 : plan.credits}
        tokenLimit={quota.unlimited ? 0 : quota.limit}
        tokenUsed={quota.used}
        intent={user.intent === "partner" ? "partner" : "user"}
      />
    </div>
  );
}
