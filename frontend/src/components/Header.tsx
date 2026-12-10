import Link from "next/link";
import { Logo } from "./Logo";

export function Header({ authed = false, lang = "en" }: { authed?: boolean; lang?: "ru" | "en" }) {
  const ru = lang === "ru";
  return (
    <header className="site-header">
      <div className="container site-header-inner">
        <Link href={ru ? "/ru" : "/"} aria-label="ABYSS home">
          <Logo />
        </Link>
        <nav className="nav" aria-label={ru ? "Основная навигация" : "Main navigation"}>
          <Link href={ru ? "/ru#features" : "/#features"}>{ru ? "Возможности" : "Features"}</Link>
          <Link href={ru ? "/ru#pricing" : "/pricing"}>{ru ? "Тарифы" : "Pricing"}</Link>
          <Link href="/partners">{ru ? "Партнёрам 5%" : "Partners 5%"}</Link>
          <Link href={ru ? "/ru#faq" : "/vs/chatgpt"}>{ru ? "Почему мы" : "Why ABYSS"}</Link>
          <Link href={ru ? "/" : "/ru"} aria-label={ru ? "English version" : "Русская версия"} className="dim">{ru ? "EN" : "RU"}</Link>
        </nav>
        <div className="header-actions">
          {authed ? (
            <Link href="/app" className="btn btn-primary btn-sm">{ru ? "Открыть ABYSS" : "Open ABYSS"}</Link>
          ) : (
            <>
              <Link href={ru ? "/login?lang=ru" : "/login"} className="btn btn-ghost btn-sm">{ru ? "Войти" : "Sign in"}</Link>
              <Link href={ru ? "/register?lang=ru" : "/register"} className="btn btn-primary btn-sm">{ru ? "Попробовать" : "Try free"}</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
