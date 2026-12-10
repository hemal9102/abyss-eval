import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { PartnerCalculator } from "@/components/PartnerCalculator";
import { CopyButton } from "@/components/Markdown";
import { getCurrentUser } from "@/lib/auth";
import { getDb, initDb } from "@shared/db";
import { getNumber, getSetting } from "@shared/settings";
import { BRAND } from "@/lib/brand";
import { usd } from "@shared/money";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Partners — earn 5% of every payment",
  description:
    "Earn 5% of every referred payment, always. Crypto payouts, no network fee.",
  alternates: { canonical: "/partners" },
};

export default async function PartnersPage() {
  await initDb();
  const user = await getCurrentUser();
  const firstRate = await getNumber("ref_first_payment_rate");
  const l2 = await getNumber("ref_l2_rate");
  const minPayout = await getNumber("ref_min_payout_usd");
  const hold = await getNumber("ref_hold_days");
  const leaderboard = (await getDb()
    .prepare(
      `SELECT u.name, u.ref_code, COALESCE(SUM(e.amount_kop),0) AS total, COUNT(DISTINCT e.source_user_id) AS people
       FROM referral_earnings e JOIN users u ON u.id = e.user_id
       WHERE e.status != 'clawback' AND e.created_at > ?
       GROUP BY u.id ORDER BY total DESC LIMIT 10`
    )
    .all(new Date(Date.now() - 30 * 86_400_000).toISOString())) as { name: string; ref_code: string; total: number; people: number }[];

  const appUrl = (await getSetting("app_url")) || BRAND.url;
  const link = user ? `${appUrl.replace(/\/$/, "")}/r/${user.ref_code}` : `${appUrl.replace(/\/$/, "")}/r/DEMO01`;

  return (
    <>
      <Header authed={Boolean(user)} />
      <main>
        <section className="section">
          <div className="container hero-grid">
            <div>
              <span className="badge badge-live mb-16">partner network · {firstRate}% of every payment</span>
              <h1 className="h1">
                <span className="lime">{firstRate}%</span>
                <br />
                of every payment.
                <br />
                Always.
              </h1>
              <p className="lead mt-24">
                No thresholds, no diminishing rates. Get <b>{firstRate}% of every payment</b> of a referred customer, forever.
                Plus {l2}% from their friends. Crypto payouts, no network fee.
              </p>
              <div className="hero-cta">
                <Link href={user ? "/app/referrals" : "/register?intent=partner"} className="btn btn-primary btn-lg">
                  {user ? "Open partner dashboard" : "Get your link"}
                </Link>
                <Link href="/pricing" className="btn btn-outline btn-lg">
                  What friends pay
                </Link>
              </div>
              <p className="hero-note">Two-minute signup · no deposit · payouts from {usd(minPayout * 100)}</p>
            </div>
            <div className="card">
              <span className="eyebrow">your link</span>
              <h2 className="h3" style={{ fontSize: 22 }}>
                {user ? "Copy and send" : "Appears right after signup"}
              </h2>
              <div className="ref-link mt-16">
                <input className="input" readOnly value={link} aria-label="Referral link" />
                {user && <CopyButton text={link} label="Copy" />}
              </div>
              <hr />
              <div className="grid-2">
                <div className="stat">
                  <div className="stat-label">every payment</div>
                  <div className="stat-value lime">{firstRate}%</div>
                </div>
                <div className="stat">
                  <div className="stat-label">from level 2</div>
                  <div className="stat-value">{l2}%</div>
                </div>
              </div>
              <p className="tiny dim mt-16">
                {hold}-day hold for refunds. Payout on the 5th or on request. USDT, BTC, card or SBP. Taxes are the partner’s
                responsibility.
              </p>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">mechanics</span>
              <h2 className="h2">Three steps. No fees and no “levels for $300”.</h2>
              <p className="lead mt-16">You bring traffic, we pay for outcomes. Not clicks, not signups. Only real payments.</p>
            </div>
            <div className="steps">
              <div className="step">
                <h3>1. Sign up</h3>
                <p>Choose “I want to earn”, grab your personal link and ready-made creative. Entry is free.</p>
              </div>
              <div className="step">
                <h3>2. Bring a friend</h3>
                <p>They buy any plan. You get {firstRate}% of every payment, with no deduction or network fee.</p>
              </div>
              <div className="step">
                <h3>3. Let the network grow</h3>
                <p>Friends bring friends — you get {l2}% of their payments too. Withdraw to a crypto wallet, card or SBP.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="container grid-2">
            <PartnerCalculator />
            <div className="stack">
              <div className="card">
                <h3 className="h3">Rules without fine print</h3>
                <ul className="small muted mt-16" style={{ display: "grid", gap: 9 }}>
                  <li>{firstRate}% of every referred payment, with no time limit.</li>
                  <li>{l2}% of every level-two payment, with no time limit.</li>
                  <li>{hold}-day hold in case of refunds. Funds unlock after the hold.</li>
                  <li>Minimum withdrawal {usd(minPayout * 100)}. No network fee.</li>
                  <li>Commissions only on real payments. Trials, codes and refunds do not count.</li>
                  <li>Taxes are the partner’s responsibility. A contract is available on request.</li>
                </ul>
              </div>
              <div className="card-soft">
                <h3 className="h3" style={{ fontSize: 19 }}>
                  What is ready
                </h3>
                <p className="small muted mt-8">
                  Link, Telegram and story copy, ten hooks, an income calculator and a leaderboard. Everything in the
                  dashboard — no need to invent creative from scratch.
                </p>
                <Link href="/partners/toolkit" className="btn btn-outline btn-sm mt-16">
                  Open the partner kit
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="container">
            <div className="between">
              <div>
                <span className="eyebrow">leaderboard</span>
                <h2 className="h2">Top network, 30 days</h2>
              </div>
              <span className="badge">auto-updated</span>
            </div>
            <div className="table-wrap mt-24">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Partner</th>
                    <th>Friends</th>
                    <th>Earned</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.length === 0 && (
                    <tr>
                      <td colSpan={4} className="empty">
                        The first month is your chance to top this table.
                      </td>
                    </tr>
                  )}
                  {leaderboard.map((row, i) => (
                    <tr key={row.ref_code}>
                      <td className="mono">{i + 1}</td>
                      <td>
                        {row.name.split(" ")[0]} <span className="dim mono tiny">{row.ref_code}</span>
                      </td>
                      <td>{row.people}</td>
                      <td className="lime">{usd(row.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="container narrow">
            <h2 className="h2 mb-16">Partner questions.</h2>
            <div className="faq">
              {[
                ["Is this a pyramid scheme?", "In the legal sense it is an affiliate program, not a pyramid: no entry fee, payouts come from real subscription revenue. Two levels simply let the network grow."],
                ["When do I get paid?", `After the ${hold}-day hold. Withdraw on the 5th or on request once you reach ${usd(minPayout * 100)}.`],
                ["Do renewals count?", `Yes. Every payment counts, and the rate never drops: ${firstRate}% now and ${firstRate}% on every renewal.`],
                ["Where does the money come from?", "A ×10 markup: monthly COGS is roughly 10% of price. The 5% commission is a predictable acquisition cost, and a partner is a paid channel with pay-for-result pricing."],
                ["What if a friend refunds?", "The commission on that invoice is clawed back. Already-paid amounts are offset in the next period."],
                ["Can I earn without a blog?", "Yes: personal recommendations, chats, communities, stories. Ten friends on Shadow is $4.50/mo for as long as they pay."],
                ["Do multi-accounts count?", "Yes. Your own account does not earn commission, and we watch for self-referral abuse."],
                ["How do payouts work?", "USDT (TRC-20/ERC-20), BTC, card or SBP. Enter details in the dashboard. No network fee."],
              ].map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
            <div className="row mt-24">
              <Link href={user ? "/app/referrals" : "/register?intent=partner"} className="btn btn-primary">
                Get your link
              </Link>
              <Link href="/legal/partners" className="btn btn-ghost">
                Partner agreement
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
