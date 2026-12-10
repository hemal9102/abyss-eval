import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { PricingExplorer } from "@/components/PricingExplorer";
import { getCurrentUser } from "@/lib/auth";
import { getPublicOffers, getOffer } from "@shared/offers";
import { getNumber } from "@shared/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "ABYSS from $9/month. Token limits from 2M to 50M, Pro model, teams, white-label. First 150 credits free. Crypto, card or SBP.",
  alternates: { canonical: "/pricing", languages: { en: "/pricing", ru: "/ru" } },
};

export default async function PricingPage() {
  const user = await getCurrentUser();
  const offers = await getPublicOffers();
  const enterprise = await getOffer("enterprise");
  if (enterprise) offers.push(enterprise);

  return (
    <>
      <Header authed={Boolean(user)} />
      <main className="section">
        <div className="container">
          <div className="section-head">
            <span className="eyebrow">pricing</span>
            <h1 className="h1" style={{ fontSize: "clamp(40px, 6vw, 72px)" }}>
              Pay for the brain.
              <br />
              From <span className="lime">any country</span>.
            </h1>
            <p className="lead mt-16">
              Every plan carries a monthly token limit for input and output. Shadow is 2M, Abyss is 5M, Syndicate is 15M.
              The limit resets on the 1st; credits stack separately. Start with 150 free.
            </p>
          </div>
          <PricingExplorer offers={offers} authed={Boolean(user)} fx={await getNumber("fx_rub")} fxEur={await getNumber("fx_eur_rub")} />

          <div className="grid-3 mt-40">
            <div className="card">
              <h3 className="h3" style={{ fontSize: 19 }}>
                No auto-renewal
              </h3>
              <p className="small muted mt-8">
                Renew manually. No card on file. Pay with crypto, card or SBP. If you do not renew, access simply expires.
              </p>
            </div>
            <div className="card">
              <h3 className="h3" style={{ fontSize: 19 }}>
                Unused time refunded
              </h3>
              <p className="small muted mt-8">
                If the service is broken and we cannot fix it, unused time is refunded. Network fees may apply.
              </p>
            </div>
            <div className="card">
              <h3 className="h3" style={{ fontSize: 19 }}>
                For business
              </h3>
              <p className="small muted mt-8">
                Invoice, contract, white-label, API. Message support and we will scope it. VAT rules depend on your
                jurisdiction.
              </p>
            </div>
          </div>

          <div className="card-soft mt-40">
            <h2 className="h3">What are tokens and credits?</h2>
            <p className="muted small mt-8">
              A token is a unit of model work, roughly 3–4 characters of English. The plan sets a monthly token limit, shown
              in the dashboard and chat; after the limit, chat pauses until next month. Credits are a smaller internal meter
              for per-request usage and are sold in packs. The Pro model burns both faster.
            </p>
          </div>

          <h2 className="h2 mt-40">Money questions.</h2>
          <div className="faq mt-16">
            {[
              ["Can I pay from anywhere?", "Yes. Crypto checkout (USDT, BTC, ETH and other assets via the gateway) is available globally. Card and SBP work where the processor supports them. Invoices are denominated in USD."],
              ["Are there hidden limits?", "Token limit per plan and maximum answer length. Both are visible in the dashboard. Free tier: 30 credits per day and a 1M token monthly limit."],
              ["Do credits roll over?", "While a subscription is active, unused credits stay. Bought packs never expire."],
              ["How do team seats work?", "Syndicate includes five people and a shared balance. Message support after purchase and we add members."],
              ["Is there a partner program?", "Yes: 5% of every payment, forever. Crypto payouts."],
              ["Can I get an invoice for my company?", "Yes, on Syndicate and Legion. Send company details to support before payment."],
            ].map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
          <div className="row mt-24">
            <Link href={user ? "/app" : "/register"} className="btn btn-primary">
              {user ? "Open ABYSS" : "Start free"}
            </Link>
            <Link href="/partners" className="btn btn-outline">
              Earn 5% of every payment
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
