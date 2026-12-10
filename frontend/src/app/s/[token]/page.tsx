import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { getPublicShare } from "@shared/chat";
import { Markdown } from "@/components/Markdown";
import { BRAND } from "@/lib/brand";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const data = await getPublicShare(token);
  if (!data) return { title: "Answer not found" };
  const plain = data.message.content.replace(/[#*_`>]/g, "").slice(0, 180);
  return {
    title: `${data.chatTitle} — ABYSS answer`,
    description: plain,
    openGraph: { title: `${data.chatTitle} — ABYSS`, description: plain, type: "article" },
  };
}

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await getPublicShare(token);
  if (!data) notFound();
  const user = await getCurrentUser();
  const cta = data.ownerRef ? `/?ref=${encodeURIComponent(data.ownerRef)}` : "/register";

  return (
    <>
      <Header authed={Boolean(user)} />
      <main className="share-wrap">
        <span className="badge badge-live mb-16">answer from ABYSS</span>
        <p className="h3 mb-16">{data.chatTitle}</p>
        <article className="share-card">
          <Markdown>{data.message.content}</Markdown>
          <div className="share-watermark">
            <span>generated in {BRAND.name} · {data.ownerName}</span>
            <span>dark mode</span>
          </div>
        </article>
        <div className="card mt-24 between">
          <div>
            <h2 className="h3" style={{ fontSize: 22 }}>
              Ask your own question
            </h2>
            <p className="small muted mt-8">150 credits on signup. No card, no VPN.</p>
          </div>
          <Link href={cta} className="btn btn-primary">
            Open ABYSS
          </Link>
        </div>
      </main>
      <Footer />
    </>
  );
}
