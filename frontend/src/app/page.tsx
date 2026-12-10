import Link from "next/link";
import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { HeroDemo } from "@/components/HeroDemo";
import { PricingExplorer } from "@/components/PricingExplorer";
import { getCurrentUser } from "@/lib/auth";
import { getPublicOffers, getOffer } from "@shared/offers";
import { getDb, initDb } from "@shared/db";
import { getNumber, getSetting } from "@shared/settings";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${BRAND.name} — ${BRAND.tagline}`,
  description: BRAND.description,
  alternates: { canonical: "/", languages: { en: "/", ru: "/ru" } },
};

export default async function Home() {
  await initDb();
  const user = await getCurrentUser();
  const offers = await getPublicOffers();
  const enterprise = await getOffer("enterprise");
  if (enterprise) offers.push(enterprise);
  const presets = (await getDb().prepare("SELECT * FROM presets WHERE active = 1 ORDER BY sort LIMIT 6").all()) as {
    id: string;
    emoji: string;
    title: string;
    description: string;
  }[];
  const announcement = await getSetting("announcement");
  const bot = (await getSetting("support_tg")) || BRAND.supportTg;
  return (
    <>
      <Header authed={Boolean(user)} />
      {announcement && (
        <div className="announce">
          <span className="badge badge-live">launch</span>
          <span>{announcement}</span>
        </div>
      )}

      <main>
        <section className="hero">
          <div className="container hero-grid">
            <div>
              <span className="badge badge-live mb-16">ABYSS-1 · crypto checkout · no VPN</span>
              <h1 className="h1">
                AI without
                <br />
                the <span className="lime">polite</span>
                <br />
                refusals.
              </h1>
              <p className="lead mt-24">
                ABYSS is dark AI for people who ship: production code, brutal strategy, copy that sells, reviews with no
                cushion. Fewer “great question!” — more finished work. Pay from anywhere with crypto.
              </p>
              <div className="hero-cta">
                <Link href={user ? "/app" : "/register"} className="btn btn-primary btn-lg">
                  {user ? "Continue in ABYSS" : "Try 150 credits free"}
                </Link>
                <Link href="/partners" className="btn btn-outline btn-lg">
                  Earn 5% per referral
                </Link>
              </div>
              <p className="hero-note">150 free credits · no card · USDT / BTC / ETH · 18+</p>
              <div className="hero-stats">
                <div className="hero-stat">
                  <b>1M</b>
                  <span>context window</span>
                </div>
                <div className="hero-stat">
                  <b>5%</b>
                  <span>of every partner payment</span>
                </div>
                <div className="hero-stat">
                  <b>24/7</b>
                  <span>no weekends</span>
                </div>
              </div>
            </div>
            <HeroDemo />
          </div>
        </section>

        <div className="hero-ticker">
          <span>
            ● <b>NO CORPORATE VOICE</b>
          </span>
          <span>USDT · BTC · ETH · CARD</span>
          <span>
            ● <b>CODE · STRATEGY · COPY · ROAST</b>
          </span>
          <span>150 CREDITS FREE</span>
          <span>● <b>ABYSS-1 FLASH / PRO</b></span>
          <span>CANCEL ANY TIME</span>
        </div>

        <section className="section" id="features">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">six modes</span>
              <h2 className="h2">Built for output, not for theatre.</h2>
              <p className="lead mt-16">Pick a tone. The model stops trying to be nice and starts being useful.</p>
            </div>
            <div className="feature-grid">
              {[
                ["◈", "Direct", "Verdict first, arguments second. No three-paragraph warm-up."],
                ["⌘", "Code", "TypeScript, Python, Go. Error handling, edge cases, tests. Not tutorial pseudocode."],
                ["↗", "Strategy", "P&L, funnel, unit economics, risks. What to do in 7 and 30 days — and what can kill it."],
                ["☠", "Roast", "Breaks your idea, offer and landing by weak spots. Then shows the fix."],
                ["✎", "Copy", "Three levels of aggression, benefits, objections. No corporate mush."],
                ["◎", "Research", "Decomposition, scenarios, criteria. Separates facts from assumptions."],
              ].map(([icon, title, text], i) => (
                <article className="feature" data-num={`0${i + 1}`} key={title}>
                  <div className="feature-icon">{icon}</div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="section">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">straight</span>
              <h2 className="h2">Why not just another chat window.</h2>
            </div>
            <div className="scroll-x">
              <table className="compare">
                <thead>
                  <tr>
                    <th style={{ width: "34%" }}>Criterion</th>
                    <th>Frontier chatbot</th>
                    <th>Raw API access</th>
                    <th className="us">ABYSS</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Pay from anywhere</td>
                    <td className="cross">regional card roulette</td>
                    <td className="cross">card + setup</td>
                    <td className="us check">crypto, card, SBP</td>
                  </tr>
                  <tr>
                    <td>Works without VPN</td>
                    <td className="cross">often not</td>
                    <td className="cross">depends</td>
                    <td className="us check">yes</td>
                  </tr>
                  <tr>
                    <td>Direct tone out of the box</td>
                    <td>partly</td>
                    <td>DIY prompts</td>
                    <td className="us check">6 ready modes</td>
                  </tr>
                  <tr>
                    <td>Partner payouts</td>
                    <td className="cross">no</td>
                    <td className="cross">no</td>
                    <td className="us check">5% of every payment</td>
                  </tr>
                  <tr>
                    <td>Entry price</td>
                    <td>~$20 / mo</td>
                    <td>per token</td>
                    <td className="us">$9 / mo</td>
                  </tr>
                  <tr>
                    <td>Free start</td>
                    <td className="cross">limited</td>
                    <td className="cross">no</td>
                    <td className="us check">150 credits</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="tiny dim mt-16">
              * “Uncensored” is marketing, not an absolute: law, licences and provider policy still apply. ABYSS is an
              independent service. Comparison as of 12.2026.
            </p>
          </div>
        </section>

        <section className="section">
          <div className="container">
            <div className="between">
              <div className="section-head" style={{ marginBottom: 24 }}>
                <span className="eyebrow">modes</span>
                <h2 className="h2">One intelligence. Six characters.</h2>
              </div>
              <Link href={user ? "/app" : "/register"} className="btn btn-primary">
                Open the modes
              </Link>
            </div>
            <div className="preset-grid">
              {presets.map((preset) => (
                <article className="preset-card" key={preset.id}>
                  <div className="preset-emoji">{preset.emoji}</div>
                  <h3>{preset.title}</h3>
                  <p>{preset.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="section">
          <div className="container">
            <div className="ref-banner">
              <div className="between">
                <div>
                  <span className="eyebrow">partner network</span>
                  <p className="mega-percent">5%</p>
                  <h2 className="h2 mt-8">Bring a friend. Earn on every payment.</h2>
                  <p className="lead mt-16">
                    5% of every payment, forever. Crypto payouts, no
                    network fee, 14-day hold.
                  </p>
                </div>
                <div className="stack" style={{ minWidth: 260 }}>
                  <div className="card-soft">
                    <div className="tiny dim">10 friends × Shadow plan</div>
                    <div className="h3 mt-8">$4.50/mo</div>
                    <div className="tiny dim mt-8">5% of every payment</div>
                  </div>
                  <Link href="/register?intent=partner" className="btn btn-primary">
                    Get your partner link
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="pricing">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">pricing</span>
              <h2 className="h2">Pay for the brain. Not for a middleman.</h2>
              <p className="lead mt-16">
                Monthly token limits, no auto-renewal, crypto checkout in USD. Start free and upgrade when the work pays
                for itself.
              </p>
            </div>
            <PricingExplorer offers={offers} authed={Boolean(user)} fx={await getNumber("fx_rub")} fxEur={await getNumber("fx_eur_rub")} />
          </div>
        </section>

        <section className="section" id="faq">
          <div className="container narrow">
            <span className="eyebrow">answers</span>
            <h2 className="h2 mb-16">Straight answers.</h2>
            <div className="faq">
              {[
                ["Is it really uncensored?", "More than ChatGPT: fewer “as a language model” escapes, no fear of profanity. Not absolute — law, licences and provider policy still exist. In edge cases ABYSS gives the working version and flags the border."],
                ["How do I pay from outside the US?", "Crypto. Choose a plan, hit “Pay with crypto”, pick USDT/BTC/ETH at the provider. Invoices are denominated in USD. Card and SBP work too where available."],
                ["Do credits expire?", "Bought credit packs never expire. The free tier gives 30 credits per day. The subscription token limit resets monthly."],
                ["What is the model?", "ABYSS-1, Flash and Pro, via a server-side API. You never see provider keys. We do not expose the vendor in the UI."],
                ["How do partner payouts work?", "5% of every payment, forever. Hold 14 days, minimum $20. USDT, BTC, SBP or card."],
                ["Can I get a refund?", "Yes, under the terms: if the service was broken and support could not fix it, unused time is refunded. Crypto network fees may apply."],
              ].map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="final-cta">
          <div className="container narrow">
            <span className="eyebrow" style={{ justifyContent: "center" }}>
              stop reading
            </span>
            <h2 className="h2">Test it on your own task.</h2>
            <p className="lead mt-16" style={{ margin: "16px auto 0" }}>
              150 credits on signup. No card, no VPN. Crypto checkout from anywhere.
            </p>
            <div className="row mt-24" style={{ justifyContent: "center" }}>
              <Link href={user ? "/app" : "/register"} className="btn btn-primary btn-lg">
                {user ? "Open ABYSS" : "Create account"}
              </Link>
              <a href={`https://t.me/${BRAND.telegramBot}`} className="btn btn-outline btn-lg" target="_blank" rel="noreferrer">
                Open in Telegram
              </a>
            </div>
            <p className="tiny dim mt-16">Support: {bot}</p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
