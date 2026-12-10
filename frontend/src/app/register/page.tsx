import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { AuthForm } from "@/components/AuthForm";
import { AuthSide } from "@/components/AuthSide";
import { Logo } from "@/components/Logo";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Create an account — AI access or 5% partner payouts",
  description: "Create an ABYSS account: 150 AI credits, or a partner dashboard with 5% of every payment and crypto payouts.",
};

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string; plan?: string; intent?: string; lang?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect("/app");
  const params = await searchParams;
  const jar = await cookies();
  const ref = (params.ref || jar.get("abyss_ref")?.value || "").toUpperCase().slice(0, 16);
  const intent = params.intent === "partner" || params.intent === "user" ? params.intent : ref ? "partner" : "user";
  const lang = params.lang === "ru" ? "ru" : "en";
  const toggleHref = `/register?intent=${intent}&lang=${lang === "en" ? "ru" : "en"}${ref ? `&ref=${ref}` : ""}`;
  return (
    <div className="auth-wrap">
      <AuthSide intent={intent} lang={lang} />
      <main className="auth-main">
        <div className="auth-card">
          <div className="mb-16 between">
            <Link href={lang === "en" ? "/" : "/ru"} className="tiny dim">
              ← {lang === "en" ? "Home" : "На главную"}
            </Link>
            <Link href={toggleHref} className="tiny dim">
              {lang === "en" ? "RU" : "EN"}
            </Link>
          </div>
          {ref && (
            <div className="form-ok mb-16">
              {lang === "en" ? "You were invited. +150 credits will be added after signup." : "Тебя пригласили. Бонус за друга уже в аккаунте после регистрации."}
            </div>
          )}
          {intent === "partner" && (
            <div className="card-soft mb-16" style={{ padding: 14 }}>
              <div className="tiny dim">{lang === "en" ? "Partner terms" : "Условия партнёра"}</div>
              <div className="small mt-8">
                <b className="lime">5%</b> {lang === "en" ? "of every payment, always" : "с каждого платежа, всегда"}
              </div>
            </div>
          )}
          <AuthForm mode="register" refCode={ref} intent={intent} lang={lang} />
          <div className="mt-24" style={{ opacity: 0.6 }}>
            <Logo />
          </div>
        </div>
      </main>
    </div>
  );
}
