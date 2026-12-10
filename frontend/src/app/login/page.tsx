import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { AuthSide } from "@/components/AuthSide";
import { Logo } from "@/components/Logo";
import { getCurrentUser } from "@/lib/auth";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in" };

function safeNext(value: string | undefined): string | undefined {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return undefined;
  return value.slice(0, 200);
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; lang?: string }> }) {
  const user = await getCurrentUser();
  if (user) redirect("/app");
  const params = await searchParams;
  const lang = params.lang === "ru" ? "ru" : "en";
  const jar = await cookies();
  const ref = jar.get("abyss_ref")?.value;
  return (
    <div className="auth-wrap">
      <AuthSide lang={lang} />
      <main className="auth-main">
        <div className="auth-card">
          <div className="mb-16 between">
            <Link href={lang === "ru" ? "/ru" : "/"} className="tiny dim">← {lang === "ru" ? "На главную" : "Home"}</Link>
            <Link href={`/login?lang=${lang === "ru" ? "en" : "ru"}`} className="tiny dim">{lang === "ru" ? "EN" : "RU"}</Link>
          </div>
          {params.error === "link" && <div className="form-error mb-16">{lang === "ru" ? "Ссылка входа устарела. Запроси новую у бота." : "That sign-in link expired. Request a new one from the bot."}</div>}
          <AuthForm mode="login" next={safeNext(params.next)} refCode={ref} lang={lang} />
          <div className="mt-24" style={{ opacity: 0.6 }}>
            <Logo />
          </div>
        </div>
      </main>
    </div>
  );
}
