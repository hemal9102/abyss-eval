import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Markdown } from "@/components/Markdown";
import { getLegal, LEGAL } from "@/lib/legal";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return Object.keys(LEGAL).map((doc) => ({ doc }));
}

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> {
  const { doc } = await params;
  const legal = getLegal(doc);
  return legal ? { title: legal.title, description: legal.intro } : {};
}

export default async function LegalPage({ params, searchParams }: { params: Promise<{ doc: string }>; searchParams: Promise<{ lang?: string }> }) {
  const { doc } = await params;
  const legal = getLegal(doc);
  if (!legal) notFound();
  const lang = (await searchParams).lang === "ru" ? "ru" : "en";
  const user = await getCurrentUser();
  return (
    <>
      <Header authed={Boolean(user)} lang={lang} />
      <main className="section">
        <div className="container narrow">
          <span className="eyebrow">{lang === "ru" ? "документы" : "legal"}</span>
          <h1 className="h1" style={{ fontSize: "clamp(36px, 5vw, 58px)" }}>{legal.title}</h1>
          <p className="lead mt-16">{legal.intro}</p>
          <p className="tiny dim mt-16">Updated: {legal.updated}. Template: insert your entity details before launch and have counsel review.</p>
          <article className="mt-40"><Markdown>{legal.body}</Markdown></article>
          <p className="tiny dim mt-24">{lang === "ru" ? "Английская версия — основная; русский перевод уточняется." : "The English version is the governing text."}</p>
        </div>
      </main>
      <Footer lang={lang} />
    </>
  );
}
