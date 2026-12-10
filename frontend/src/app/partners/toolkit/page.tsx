import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { CopyButton } from "@/components/Markdown";
import { getCurrentUser } from "@/lib/auth";
import { getSetting } from "@shared/settings";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Partner kit — copy, hooks, links",
  description: "Ready creative for ABYSS partners: 10 hooks, Telegram posts, stories, audiences and rules. Keep 5% of every payment.",
};

export default async function ToolkitPage() {
  const user = await getCurrentUser();
  const appUrl = (await getSetting("app_url")) || BRAND.url;
  const link = user ? `${appUrl.replace(/\/$/, "")}/r/${user.ref_code}` : `${appUrl.replace(/\/$/, "")}/r/DEMO01`;

  const hooks = [
    "ChatGPT says “as a language model”. ABYSS just does the job.",
    "Asked an AI for an offer. Got three variants without “innovative solutions”.",
    "Wasted two hours on prompts? Here are six modes already tuned.",
    "An AI that does not flinch at profanity or spicy topics.",
    "Code that runs, not pseudocode from a tutorial.",
    "It tore my landing page apart in five minutes. Brutally useful.",
    "150 credits free. No card, no VPN.",
    "What if the AI answered like a growth operator, not a polite intern?",
    "Earn 5% of every payment: ABYSS pays for traffic, not clicks.",
    "One service: code, strategy, copy, roast. No subscription zoo.",
  ];

  const telegramPosts = [
    `Found a service that does not waste my time on “great question!”. ABYSS answers like someone who has to ship: code, an offer, a teardown — straight to the point.

150 credits free, no card: ${link}`,
    `If you write code or copy for a living, look at ABYSS. Six modes: code, strategy, copy, roast. No prompt assembly required.

Entry is free, pay with crypto or card later: ${link}`,
    `Partners: this is not another “passive income” pitch. ABYSS pays 5% of every referral payment, always. Crypto payouts, no network fee.

Grab a link and run the calculator: ${appUrl.replace(/\/$/, "")}/partners`,
  ];

  const stories = [
    `Asked ABYSS to “break my offer by weak spots”. Got three holes and fixes. 150 credits free — link in bio.`,
    `AI without VPN and polite refusals. Code, strategy, copy. ABYSS. Link in bio.`,
    `Partner math: 10 friends × Shadow = $4.50/mo, forever. Link in bio, keep 5%.`,
  ];

  const audiences = [
    "Telegram, Discord and Slack communities about freelancing, marketing, code and AI",
    "Developer, designer and copywriter chats",
    "Students and juniors who need a 24/7 mentor",
    "Small business: offers, landing pages, copy",
    "Agencies: white-label and API",
    "Crypto communities: payment without card roulette",
  ];

  return (
    <>
      <Header authed={Boolean(user)} />
      <main className="section">
        <div className="container narrow">
          <span className="eyebrow">partner kit</span>
          <h1 className="h1" style={{ fontSize: "clamp(38px, 6vw, 64px)" }}>
            Do not invent creative.
            <br />
            <span className="lime">Take it ready-made.</span>
          </h1>
          <p className="lead mt-16">
            Link, hooks, posts and stories are written. Your job is to pick a channel and send. We pay 5% of every
            payment.
          </p>
          <div className="card mt-24">
            <span className="eyebrow">your link</span>
            <div className="ref-link mt-16">
              <input className="input" readOnly value={link} aria-label="Referral link" />
              <CopyButton text={link} label="Copy" />
            </div>
            {!user && (
              <p className="tiny dim mt-8">
                Demo link. <Link href="/register?intent=partner" className="lime">Sign up</Link> for your own.
              </p>
            )}
          </div>

          <h2 className="h2 mt-40">10 hooks</h2>
          <p className="small muted">The first line does the work. Take any and adapt to your channel.</p>
          <div className="stack mt-16">
            {hooks.map((hook, index) => (
              <div className="card-soft between" key={hook}>
                <p className="small">
                  <span className="mono dim">{String(index + 1).padStart(2, "0")}</span> {hook}
                </p>
                <CopyButton text={hook} label="Copy" />
              </div>
            ))}
          </div>

          <h2 className="h2 mt-40">Telegram posts</h2>
          <div className="stack mt-16">
            {telegramPosts.map((post, index) => (
              <div className="card" key={post.slice(0, 24)}>
                <div className="between">
                  <span className="eyebrow">variant {index + 1}</span>
                  <CopyButton text={post} label="Copy post" />
                </div>
                <p className="small mt-16" style={{ whiteSpace: "pre-line" }}>{post}</p>
              </div>
            ))}
          </div>

          <h2 className="h2 mt-40">Stories</h2>
          <div className="stack mt-16">
            {stories.map((story, index) => (
              <div className="card-soft between" key={story.slice(0, 24)}>
                <p className="small">“{story}”</p>
                <CopyButton text={story} label={`Text ${index + 1}`} />
              </div>
            ))}
          </div>

          <h2 className="h2 mt-40">Where to find an audience</h2>
          <ul className="small muted mt-16" style={{ display: "grid", gap: 8 }}>
            {audiences.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>

          <h2 className="h2 mt-40">Three rules</h2>
          <div className="grid-3 mt-16">
            <div className="card-soft"><b>Do not spam.</b><p className="small muted mt-8">One post per chat, then answer questions. Three conversations beat 30 links.</p></div>
            <div className="card-soft"><b>Do not promise zero censorship.</b><p className="small muted mt-8">Say “fewer polite refusals”. It is true and sets the right expectation.</p></div>
            <div className="card-soft"><b>Lead with free access.</b><p className="small muted mt-8">150 credits without a card converts better than a plan. Payment comes after value.</p></div>
          </div>

          <div className="row mt-32">
            <Link href={user ? "/app/referrals" : "/register?intent=partner"} className="btn btn-primary btn-lg">
              {user ? "Open dashboard" : "Become a partner"}
            </Link>
            <Link href="/partners" className="btn btn-outline btn-lg">
              Program rules
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
