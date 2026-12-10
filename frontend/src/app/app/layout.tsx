import { requireUser } from "@/lib/auth";
import { getUserChats } from "@shared/chat";
import { AppShell } from "@/components/AppShell";
import { PLANS } from "@shared/plans";
import { getNumber } from "@shared/settings";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const daily = await getNumber("free_daily_credits");
  const historyDays = user.role === "admin" ? 365 : user.plan === "free" ? await getNumber("free_history_days") : 30;
  const chats = await getUserChats(user.id, historyDays);
  const plan = PLANS[user.plan as keyof typeof PLANS] || PLANS.free;
  const planTotal = user.role === "admin" ? 100000 : user.plan === "free" ? Math.max(150, daily) : plan.credits;

  return (
    <AppShell
      name={user.name}
      planName={user.role === "admin" ? "Owner" : plan.name}
      planTotal={user.role === "admin" ? 100000 : planTotal}
      balance={user.credits_milli}
      chats={chats.map((c) => ({ id: c.id, title: c.title }))}
      isAdmin={user.role === "admin"}
      lang={user.lang === "ru" ? "ru" : "en"}
    >
      {children}
    </AppShell>
  );
}
