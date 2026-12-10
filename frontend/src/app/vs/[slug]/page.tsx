import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { getCurrentUser } from "@/lib/auth";

const PAGES: Record<
  string,
  {
    title: string;
    h1: string;
    lead: string;
    rows: [string, string, string][];
    stronger: string[];
    weaker: string[];
  }
> = {
  chatgpt: {
    title: "ABYSS vs ChatGPT",
    h1: "ChatGPT is for everyone. ABYSS is for people who ship.",
    lead: "ChatGPT is the stronger ecosystem. ABYSS is faster to start, cheaper to test and allergic to corporate tone. Here is an honest comparison.",
    rows: [
      ["Payment", "Card, regional restrictions", "Crypto, card, SBP"],
      ["Access", "Account + region checks", "Plain site or bot, no VPN"],
      ["Default tone", "Polite, caveated", "Dark preset: verdict then arguments"],
      ["Entry price", "~$20 / month", "$9 / month; 150 credits free"],
      ["Money from friends", "No", "5% of every payment"],
      ["Ecosystem", "Voice, images, apps, memory", "Chat, code, copy, strategy, sharing"],
    ],
    stronger: ["Voice mode and mobile apps", "Image generation", "Memory across chats", "Huge ecosystem and integrations"],
    weaker: ["Price and regional access", "Signup speed", "Directness without “great question!”", "Partner program"],
  },
  claude: {
    title: "ABYSS vs Claude",
    h1: "Same league. Fewer velvet gloves.",
    lead: "Claude writes beautifully and is strong at long documents. ABYSS is built for output under pressure: code, offers, reviews, decisions. Pick by task, not by brand.",
    rows: [
      ["Default voice", "Literary, careful", "Direct, no warm-up"],
      ["Payment", "Card, regional restrictions", "Crypto, card, SBP"],
      ["Price", "$20+ / month", "From $9 / month"],
      ["Code", "Strong", "Strong, with a code-first preset"],
      ["Long documents", "Excellent", "Good; 1M context, task-focused"],
      ["Partner payouts", "No", "5% of every payment"],
    ],
    stronger: ["Long-document reasoning", "Literary prose", "Enterprise ecosystem", "Image and file workflows"],
    weaker: ["Price of entry", "Regional payment friction", "Blunt mode out of the box", "Affiliate payouts"],
  },
  perplexity: {
    title: "ABYSS vs Perplexity",
    h1: "Perplexity searches. ABYSS produces.",
    lead: "Perplexity is about search with sources. ABYSS is about production: code, copy, strategy, teardown. For sourced research, Perplexity is honestly better.",
    rows: [
      ["Main job", "Search and citations", "Creation, analysis, code"],
      ["Internet", "Yes, with links", "No; model is told not to invent links"],
      ["Payment", "Card, regional limits", "Crypto, card, SBP"],
      ["Tone", "Academic", "6 modes including roast"],
      ["Files", "Yes", "Text first"],
      ["Partner program", "Weak", "5% always"],
    ],
    stronger: ["Live citations", "Fresh-data search", "File handling"],
    weaker: ["Long code and copy", "Regional payments", "Character and presets", "Partner network"],
  },
};

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return Object.keys(PAGES).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const page = PAGES[slug];
  return page ? { title: page.title, description: page.lead } : {};
}

export default async function VsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = PAGES[slug];
  if (!page) notFound();
  const user = await getCurrentUser();

  return (
    <>
      <Header authed={Boolean(user)} />
      <main className="section">
        <div className="container">
          <span className="eyebrow">comparison</span>
          <h1 className="h1" style={{ fontSize: "clamp(38px, 6vw, 76px)", maxWidth: 1000 }}>
            {page.h1}
          </h1>
          <p className="lead mt-24">{page.lead}</p>
          <div className="row mt-24">
            <Link href={user ? "/app" : "/register"} className="btn btn-primary btn-lg">
              Test it yourself
            </Link>
            <Link href="/pricing" className="btn btn-outline btn-lg">
              Pricing
            </Link>
          </div>
          <div className="scroll-x mt-40">
            <table className="compare">
              <thead>
                <tr>
                  <th style={{ width: "30%" }}>Criterion</th>
                  <th>{slug === "chatgpt" ? "ChatGPT" : slug === "claude" ? "Claude" : "Perplexity"}</th>
                  <th className="us">ABYSS</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map(([label, them, us]) => (
                  <tr key={label}>
                    <td>{label}</td>
                    <td>{them}</td>
                    <td className="us check">{us}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid-2 mt-40">
            <div className="card">
              <span className="eyebrow">honest</span>
              <h2 className="h3">Where the competitor is stronger</h2>
              <ul className="muted mt-16">
                {page.stronger.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div className="card">
              <span className="eyebrow">our focus</span>
              <h2 className="h3">Where ABYSS is stronger</h2>
              <ul className="muted mt-16">
                {page.weaker.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="card-soft mt-40">
            <h2 className="h3">Verdict without marketing</h2>
            <p className="muted mt-8">
              {slug === "chatgpt" &&
                "Need voice, images and a giant ecosystem — pay the frontier price. Need a fast, blunt tool with crypto checkout and a 5% partner cut — ABYSS."}
              {slug === "claude" &&
                "Long documents and beautiful prose are Claude’s home turf. Code, offers and honest teardowns under deadline are ours."}
              {slug === "perplexity" &&
                "For sourced search Perplexity is the better tool. For producing the artifact after research, ABYSS."}{" "}
              The sane answer is often to keep both.
            </p>
          </div>
          <p className="tiny dim mt-16">Comparison as of December 2026. Competitor features change. ABYSS is not affiliated with them.</p>
        </div>
      </main>
      <Footer />
    </>
  );
}
