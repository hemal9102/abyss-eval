import Link from "next/link";
import { Logo } from "./Logo";
import { BRAND } from "@/lib/brand";

export function Footer({ lang = "en" }: { lang?: "ru" | "en" }) {
  const ru = lang === "ru";
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <Logo />
            <p className="mt-16" style={{ maxWidth: 320 }}>
              {BRAND.tagline}. {ru ? "Независимый сервис на" : "Independent service powered by"} {BRAND.engine}.
            </p>
            <p className="tiny mt-16 dim">{ru ? "18+ · ИИ может ошибаться. Проверяй важное." : "18+ · AI can be wrong. Check what matters."}</p>
          </div>
          <div>
            <h3>{ru ? "Продукт" : "Product"}</h3>
            <div className="footer-links">
              <Link href={ru ? "/ru#pricing" : "/pricing"}>{ru ? "Тарифы" : "Pricing"}</Link>
              <Link href="/partners">{ru ? "Партнёрам" : "Partners"}</Link>
              <Link href="/vs/chatgpt">{ru ? "Сравнение" : "Compare"}</Link>
              <Link href={ru ? "/ru#faq" : "/#faq"}>FAQ</Link>
            </div>
          </div>
          <div>
            <h3>{ru ? "Документы" : "Legal"}</h3>
            <div className="footer-links">
              <Link href={ru ? "/legal/terms?lang=ru" : "/legal/terms"}>{ru ? "Оферта" : "Terms"}</Link>
              <Link href={ru ? "/legal/privacy?lang=ru" : "/legal/privacy"}>{ru ? "Конфиденциальность" : "Privacy"}</Link>
              <Link href={ru ? "/legal/refund?lang=ru" : "/legal/refund"}>{ru ? "Возврат" : "Refunds"}</Link>
              <Link href={ru ? "/legal/partners?lang=ru" : "/legal/partners"}>{ru ? "Партнёрское соглашение" : "Partner agreement"}</Link>
            </div>
          </div>
          <div>
            <h3>{ru ? "Связь" : "Contact"}</h3>
            <div className="footer-links">
              <a href={`https://t.me/${BRAND.supportTg.replace("@", "")}`} target="_blank" rel="noreferrer">{ru ? "Поддержка" : "Support"} {BRAND.supportTg}</a>
              <a href={`https://t.me/${BRAND.telegramBot}`} target="_blank" rel="noreferrer">{ru ? "Telegram-бот" : "Telegram bot"}</a>
              <a href={`mailto:${BRAND.email}`}>{BRAND.email}</a>
            </div>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} {BRAND.legalName}. {ru ? "Все права защищены." : "All rights reserved."}</span>
          <span>{ru ? "Провайдер" : "Provider"}: {BRAND.engine}. {BRAND.name} — {ru ? "сервисный знак" : "service mark"}. {ru ? "Не аффилирован с вендорами моделей." : "Not affiliated with model vendors."}</span>
        </div>
      </div>
    </footer>
  );
}
