"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "./Logo";
import { credits } from "@shared/money";

interface ChatLite {
  id: string;
  title: string;
}

export function AppShell({
  children,
  name,
  planName,
  planTotal,
  balance,
  chats,
  isAdmin,
  lang = "en",
}: {
  children: React.ReactNode;
  name: string;
  planName: string;
  planTotal: number;
  balance: number;
  chats: ChatLite[];
  isAdmin: boolean;
  lang?: "ru" | "en";
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const ru = lang === "ru";
  const t = {
    newChat: ru ? "+ Новый чат" : "+ New chat",
    history: ru ? "История" : "History",
    nothing: ru ? "Пока пусто" : "Nothing yet",
    plan: ru ? "Тариф и кредиты" : "Plan and credits",
    earn: ru ? "↗ 5% за друга" : "↗ Earn 5% per friend",
    settings: ru ? "⚙ Настройки" : "⚙ Settings",
    console: ru ? "⚡ Пульт" : "⚡ Owner console",
    topup: ru ? "Докупить" : "Top up",
    signout: ru ? "Выйти" : "Sign out",
    credits: ru ? "Кредиты" : "Credits",
    perFriend: ru ? "+5% за друга" : "+5% per friend",
    menu: ru ? "Меню" : "Menu",
    close: ru ? "Закрыть" : "Close",
  };

  useEffect(() => setOpen(false), [pathname]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push(ru ? "/ru" : "/");
    router.refresh();
  }

  const pct = planTotal > 0 ? Math.min(100, Math.max(0, (balance / (planTotal * 1000)) * 100)) : 0;

  return (
    <div className="app-shell">
      <aside className={`app-sidebar ${open ? "open" : ""}`}>
        <div className="between">
          <Link href="/app"><Logo /></Link>
          <button type="button" className="icon-btn sidebar-close" onClick={() => setOpen(false)} aria-label={t.close}>✕</button>
        </div>
        <Link href="/app" className="sidebar-new">{t.newChat}</Link>
        <div>
          <div className="sidebar-label">{t.history}</div>
          <div className="chat-list">
            {chats.length === 0 && <span className="tiny dim">{t.nothing}</span>}
            {chats.map((chat) => (
              <Link key={chat.id} href={`/app/c/${chat.id}`} className={`chat-item ${pathname === `/app/c/${chat.id}` ? "active" : ""}`}>{chat.title}</Link>
            ))}
          </div>
        </div>
        <div className="sidebar-nav" style={{ marginTop: 10 }}>
          <Link href="/app/billing" className={`sidebar-link ${pathname === "/app/billing" ? "active" : ""}`}>◈ {t.plan}</Link>
          <Link href="/app/referrals" className={`sidebar-link ${pathname === "/app/referrals" ? "active" : ""}`}>{t.earn}</Link>
          <Link href="/app/settings" className={`sidebar-link ${pathname === "/app/settings" ? "active" : ""}`}>{t.settings}</Link>
          {isAdmin && <Link href="/admin" className="sidebar-link">{t.console}</Link>}
        </div>
        <div className="sidebar-bottom">
          <div className="credits-box">
            <div className="between"><span className="dim">{planName}</span><span className="credits-num">{credits(balance)}</span></div>
            <div className="credit-bar"><i style={{ width: `${pct}%` }} /></div>
            <Link href="/app/billing" className="tiny lime" style={{ display: "inline-block", marginTop: 8 }}>{t.topup}</Link>
          </div>
          <div className="between">
            <span className="tiny dim" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={logout}>{t.signout}</button>
          </div>
        </div>
      </aside>
      {open && <button type="button" className="sidebar-backdrop" onClick={() => setOpen(false)} aria-label={t.close} />}

      <div className="app-main">
        <div className="mobile-bar">
          <button type="button" className="icon-btn" onClick={() => setOpen(true)} aria-label={t.menu}>☰</button>
          <Link href="/app"><Logo compact /></Link>
          <Link href="/app/billing" className="badge">{credits(balance)} {ru ? "кр." : "cr."}</Link>
        </div>
        <div className="app-topbar">
          <span className="badge badge-live">{planName}</span>
          <span className="tiny dim">{t.credits}: {credits(balance)}</span>
          <span className="composer-spacer" />
          <Link href="/app/referrals" className="tiny lime">{t.perFriend}</Link>
          {isAdmin && <Link href="/admin" className="btn btn-sm btn-outline">{ru ? "Пульт" : "Console"}</Link>}
        </div>
        {children}
      </div>
    </div>
  );
}
