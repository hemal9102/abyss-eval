import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { earningsHistory, referralSummary } from "@shared/referral";
import { requestPayout } from "@shared/billing";
import { getNumber, getSetting } from "@shared/settings";
import { usd, dateEn } from "@shared/money";
import { CopyButton } from "@/components/Markdown";
import { PartnerCalculator } from "@/components/PartnerCalculator";
import { BRAND } from "@/lib/brand";
import * as partners from "@shared/partners";
import { getBool } from "@shared/settings";
import { randomId } from "@shared/db";

export const dynamic = "force-dynamic";

async function requestPayoutAction(formData: FormData) {
  "use server";
  const user = await requireUser("/app/referrals");
  const method = String(formData.get("method") || "usdt");
  const destination = String(formData.get("destination") || "");
  const result = await requestPayout(user, ["usdt", "btc", "sbp", "card"].includes(method) ? method : "usdt", destination);
  redirect(result.ok ? "/app/referrals?ok=1" : `/app/referrals?error=${encodeURIComponent(result.error || "Error")}`);
}

async function savePartnerAction(formData: FormData) {
  "use server";
  const user = await requireUser("/app/referrals");
  const partner = await partners.getPartner(user.id);
  const patch: Record<string, unknown> = {
    site: String(formData.get("site") || "").trim().slice(0, 180) || null,
    audience: String(formData.get("audience") || "").trim().slice(0, 400) || null,
    postback_url: String(formData.get("postback_url") || "").trim().slice(0, 300) || null,
  };
  if (patch.postback_url && !partner.postback_url) patch.postback_secret = randomId(24);
  await partners.updatePartner(user.id, patch);
  redirect("/app/referrals?saved=1");
}

export default async function ReferralsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; welcome?: string; saved?: string }> }) {
  const user = await requireUser("/app/referrals");
  const params = await searchParams;
  await partners.ensurePartner(user.id);
  const partner = await partners.getPartner(user.id);
  const partnerStats = await partners.partnerStats(user.id);
  const partnerFlags = await partners.partnerFlags(user.id);
  const clicks = await partners.recentClicks(user.id, 10);
  const summary = await referralSummary(user.id);
  const history = await earningsHistory(user.id);
  const firstRate = await getNumber("ref_first_payment_rate");
  const l2 = await getNumber("ref_l2_rate");
  const minPayout = await getNumber("ref_min_payout_usd");
  const hold = await getNumber("ref_hold_days");
  const appUrl = (await getSetting("app_url")) || BRAND.url;
  const link = `${appUrl.replace(/\/$/, "")}/r/${user.ref_code}`;
  const shareText = "Found an AI with no VPN and no polite refusals. 150 free credits:";
  const partnerWelcome = params.welcome === "1";
  const tgShare = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareText)}`;
  const payoutsPaused = await getBool("payouts_paused");
  const payoutBlock = await partners.payoutBlockReason(user);
  const canPayout = summary.available >= minPayout * 100 && !summary.hasPendingPayout && !payoutBlock;

  return (
    <div className="app-content app-wide">
      <div className="page-head">
        <span className="eyebrow">partner dashboard</span>
        <h1>{firstRate}% of every payment. Always.</h1>
        <p>
          No limits: {firstRate}% at level one and {l2}% from level two. {hold}-day hold,
          minimum withdrawal {usd(minPayout * 100)}. Crypto, card or SBP payouts.
        </p>
      </div>

      {partnerWelcome && (
        <div className="form-ok mb-16">
          Partner dashboard is ready. Copy the link and share it - you earn {firstRate}% of every payment.
        </div>
      )}
      {params.ok && <div className="form-ok mb-16">Payout requested. We review and pay within 10 business days.</div>}
      {params.saved && <div className="form-ok mb-16">Partner profile saved.</div>}
      {params.error && <div className="form-error mb-16">{params.error}</div>}

      <div className="card-soft mb-16 between">
        <div>
          <span className="eyebrow">partner status</span>
          <p className="mt-8">
            <span className={`badge ${partner.status === "active" ? "badge-ok" : "badge-warn"}`}>{partner.status}</span>{" "}
            {partner.status === "new" && <span className="small muted">Under review. You can already earn; payouts unlock after approval.</span>}
            {partner.status === "paused" && <span className="small muted">Accruals continue, payouts are paused by admin.</span>}
            {partner.status === "active" && <span className="small muted">Approved. Payouts are available.</span>}
            {payoutsPaused && <span className="small danger"> Global payouts are paused.</span>}
          </p>
          <p className="tiny dim mt-8">
            Rates: {partner.first_rate ?? firstRate}% L1 / {partner.l2_rate ?? l2}% L2.
          </p>
        </div>
        <Link href="/partners/toolkit" className="btn btn-outline btn-sm">Creative kit</Link>
      </div>

      {partnerFlags.length > 0 && (
        <div className="card-soft mb-16">
          <b className="small">Needs attention</b>
          <ul className="small muted mt-8" style={{ display: "grid", gap: 6 }}>
            {partnerFlags.map((flag) => (
              <li key={String(flag.id)}>
                <span className={`badge ${flag.severity === "high" ? "badge-warn" : ""}`}>{String(flag.kind)}</span>{" "}
                <span className="tiny dim">{String(flag.meta || "")}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid-4">
        <div className="stat">
          <div className="stat-label">Invited</div>
          <div className="stat-value">{summary.totalInvited}</div>
          <div className="stat-note">{summary.payingInvited} paying</div>
        </div>
        <div className="stat">
          <div className="stat-label">Earned total</div>
          <div className="stat-value">{usd(summary.earned)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">On hold</div>
          <div className="stat-value">{usd(summary.pending)}</div>
          <div className="stat-note">unlocks after {hold} days</div>
        </div>
        <div className="stat" style={{ borderColor: "rgba(200,255,61,.3)" }}>
          <div className="stat-label">Available</div>
          <div className="stat-value lime">{usd(summary.available)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Clicks</div>
          <div className="stat-value">{partnerStats.clicks}</div>
          <div className="stat-note">link opens</div>
        </div>
        <div className="stat">
          <div className="stat-label">Conversion</div>
          <div className="stat-value">{partnerStats.conversion.toFixed(1)}%</div>
          <div className="stat-note">registration → payment</div>
        </div>
      </div>

      {(partner.site || partner.audience || partner.postback_url) && (
        <div className="card-soft mt-16 small muted">
          {partner.site && <div>Site: {partner.site}</div>}
          {partner.audience && <div className="mt-8">Audience: {partner.audience}</div>}
          {partner.postback_url && <div className="mt-8 mono tiny">postback: {partner.postback_url}</div>}
        </div>
      )}

      <div className="card-soft mt-16 between">
        <div>
          <b className="small">Need creative?</b>
          <p className="tiny dim mt-8">10 hooks, posts and stories are in the partner kit. Do not start from a blank page.</p>
        </div>
        <Link href="/partners/toolkit" className="btn btn-outline btn-sm">
          Open kit
        </Link>
      </div>

      <div className="card mt-24">
        <div className="between">
          <div>
            <span className="eyebrow">your link</span>
            <h2 className="h3" style={{ fontSize: 21 }}>
              Send it in one tap
            </h2>
          </div>
          <span className="badge">code {user.ref_code}</span>
        </div>
        <div className="ref-link mt-16">
          <input className="input" value={link} readOnly aria-label="Referral link" />
          <CopyButton text={link} label="Copy" />
        </div>
        <div className="row mt-16">
          <a className="btn btn-sm btn-outline" href={tgShare} target="_blank" rel="noreferrer">
            Telegram
          </a>
          <a
            className="btn btn-sm btn-outline"
            href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${link}`)}`}
            target="_blank"
            rel="noreferrer"
          >
            WhatsApp
          </a>
          <a
            className="btn btn-sm btn-outline"
            href={`https://x.com/intent/post?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noreferrer"
          >
            X
          </a>
          <CopyButton text={`${shareText}\n${link}\n\nABYSS is dark AI. First 150 credits free.`} label="Copy text" />
        </div>
        <div className="grid-2 mt-24">
          <div className="card-soft">
            <span className="tiny dim">Telegram template</span>
            <p className="small mt-8">
              “Found an AI with no polite refusals. Code, strategy and copy without filler. 150 credits free on my link — {link}”
            </p>
          </div>
          <div className="card-soft">
            <span className="tiny dim">Story template</span>
            <p className="small mt-8">
              “Tired of hedge-speak? Try ABYSS on your own project. Link in bio. First 150 credits are free.”
            </p>
          </div>
        </div>
      </div>

      <div className="grid-2 mt-24">
        <PartnerCalculator />
        <div className="card">
          <h2 className="h3">Withdraw</h2>
          <p className="small muted mt-8">
            Available: {usd(summary.available)}. Minimum {usd(minPayout * 100)}. Hold {hold} days. Paid within 10 business
            days after review.
          </p>
          <form action={requestPayoutAction} className="stack mt-16">
            <label className="field">
              <span>Method</span>
              <select className="select" name="method">
                <option value="usdt">USDT (TRC-20)</option>
                <option value="btc">BTC</option>
                <option value="card">Card</option>
                <option value="sbp">SBP</option>
              </select>
            </label>
            <label className="field">
              <span>Destination</span>
              <input className="input" name="destination" placeholder="USDT/BTC address, card or SBP phone" required />
            </label>
            <button type="submit" className="btn btn-primary" disabled={!canPayout}>
              {payoutBlock
                ? payoutBlock
                : summary.hasPendingPayout
                  ? "Request already processing"
                  : canPayout
                    ? `Withdraw ${usd(summary.available)}`
                    : `${usd(Math.max(0, minPayout * 100 - summary.available))} to go`}
            </button>
          </form>
          <p className="tiny dim mt-16">
            Taxes are your responsibility. A contract is available. Terms in the{" "}
            <Link href="/legal/partners" className="lime">
              partner agreement
            </Link>
            .
          </p>
        </div>
      </div>

      <div className="grid-2 mt-24">
        <div className="card">
          <h2 className="h3">Partner profile</h2>
          <p className="small muted mt-8">Tell us where you publish. Admins see this during review.</p>
          <form action={savePartnerAction} className="stack mt-16">
            <label className="field"><span>Site or channel</span><input className="input" name="site" defaultValue={partner.site || ""} placeholder="https://t.me/..." /></label>
            <label className="field"><span>Audience</span><textarea className="textarea" name="audience" defaultValue={partner.audience || ""} placeholder="Freelancers, developers, 12k followers" /></label>
            <label className="field"><span>Postback URL (optional)</span><input className="input" name="postback_url" defaultValue={partner.postback_url || ""} placeholder="https://your-crm/postback" /></label>
            <button type="submit" className="btn btn-outline">Save profile</button>
          </form>
          {partner.postback_url && <p className="tiny dim mt-8">Each postback is signed with X-ABYSS-Signature (HMAC-SHA256).</p>}
        </div>
        <div className="card">
          <h2 className="h3">Recent clicks</h2>
          <div className="table-wrap mt-16">
            <table className="table">
              <thead><tr><th>Time</th><th>UTM</th><th>Country/IP</th></tr></thead>
              <tbody>
                {clicks.length === 0 && <tr><td colSpan={3} className="empty">No clicks yet.</td></tr>}
                {clicks.map((click) => (
                  <tr key={String(click.id)}>
                    <td className="tiny dim">{dateEn(String(click.created_at))}</td>
                    <td className="tiny">{[click.utm_source, click.utm_medium, click.utm_campaign].filter(Boolean).join(" / ") || "—"}</td>
                    <td className="tiny mono">{String(click.ip || "—")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <h2 className="h3 mt-40">Earnings</h2>
      <div className="table-wrap mt-16">
        <table className="table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Friend</th>
              <th>Level</th>
              <th>Rate</th>
              <th>Amount</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {history.length === 0 && (
              <tr>
                <td colSpan={6} className="empty">
                  Nothing yet. Send the link to a first friend — earnings appear here.
                </td>
              </tr>
            )}
            {history.map((earning) => (
              <tr key={String(earning.id)}>
                <td className="tiny dim">{dateEn(String(earning.created_at))}</td>
                <td>{earning.source_name || "friend"}</td>
                <td>{String(earning.level)}</td>
                <td>{String(earning.rate)}%</td>
                <td>{usd(Number(earning.amount_kop))}</td>
                <td>
                  <span className={`badge ${String(earning.status) === "approved" ? "badge-ok" : ""}`}>{String(earning.status)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tiny dim mt-16">
        Pending earnings unlock {hold} days later. A refunded invoice triggers a clawback.
      </p>
    </div>
  );
}
