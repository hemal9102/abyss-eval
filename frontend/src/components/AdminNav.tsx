"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin", label: "◉ Пульт" },
  { href: "/admin/users", label: "◎ Люди" },
  { href: "/admin/invoices", label: "$ Счета" },
  { href: "/admin/referrals", label: "↗ Сеть" },
  { href: "/admin/partners", label: "◈ Партнёры" },
  { href: "/admin/payments", label: "$ Платежи" },
  { href: "/admin/notifications", label: "✉ Уведомления" },
  { href: "/admin/codes", label: "⌘ Коды" },
  { href: "/admin/presets", label: "◈ Режимы" },
  { href: "/admin/settings", label: "⚙ Настройки" },
  { href: "/admin/audit", label: "≡ Журнал" },
];

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav className="admin-nav">
      {LINKS.map((link) => (
        <Link key={link.href} href={link.href} className={pathname === link.href ? "active" : ""}>
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
