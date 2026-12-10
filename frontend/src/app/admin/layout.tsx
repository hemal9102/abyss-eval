import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { AdminNav } from "@/components/AdminNav";
import { Logo } from "@/components/Logo";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  return (
    <div className="admin-shell">
      <aside className="admin-side">
        <div className="between">
          <Link href="/admin">
            <Logo />
          </Link>
          <span className="tag">ADMIN</span>
        </div>
        <AdminNav />
        <div style={{ marginTop: "auto" }} className="stack">
          <div className="tiny dim">{user.name}</div>
          <Link href="/app" className="btn btn-sm btn-outline">
            В приложение
          </Link>
          <Link href="/" className="tiny dim">
            На сайт
          </Link>
          <span className="tiny dim">{BRAND.domain}</span>
        </div>
      </aside>
      <main className="admin-main">{children}</main>
    </div>
  );
}
