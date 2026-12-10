import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getDb } from "@shared/db";
import { getOffer, getPublicOffers } from "@shared/offers";
import { invoiceInstructions } from "@shared/billing";
import { credits, dateEn, daysLeft, money, tokensShort, usd, type Currency } from "@shared/money";
import { BuyButton } from "@/components/BuyButton";
import { cryptoQuote } from "@/lib/crypto";
import { RedeemForm } from "@/components/RedeemForm";
import { InvoicePoller } from "@/components/InvoicePoller";
import { CopyButton } from "@/components/Markdown";
import { PLANS } from "@shared/plans";
import { tokenQuota } from "@shared/quota";
import type { Invoice } from "@shared/types";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-dynamic";

async function setCurrency(formData: FormData) {
  "use server";
  const user = await requireUser("/app/billing");
  const currency = String(formData.get("currency") || "usd");
  if (!["usd", "eur", "rub"].includes(currency)) return;
  await getDb().prepare("UPDATE users SET currency = ? WHERE id = ?").run(currency, user.id);
  redirect("/app/billing");
}

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ invoice?: string; offer?: string }>;
}) {
  const user = await requireUser("/app/billing");
  const params = await searchParams;
  const db = getDb();
  const offers = await getPublicOffers();
  const enterprise = await getOffer("enterprise");
  const topup = await getOffer("topup");
  if (enterprise) offers.push(enterprise);
  const plan = PLANS[user.plan as keyof typeof PLANS] || PLANS.free;
  const currency: Currency = (["usd", "eur", "rub"].includes(user.currency) ? user.currency : "usd") as Currency;
  const quota = await tokenQuota(user);
  const tokensPct = quota.unlimited || quota.limit === 0 ? 100 : Math.min(100, (quota.used / quota.limit) * 100);

  const invoices = (await db.prepare("SELECT * FROM invoices WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").all(user.id)) as Invoice[];
  const selected = params.invoice ? (invoices.find((i) => i.id === params.invoice) as Invoice | undefined) : undefined;
  const selectedOffer = selected ? await getOffer(selected.offer_id) : null;
  const instructions = selected && ["pending", "underpaid"].includes(selected.status) ? await invoiceInstructions(selected) : null;
  let meta: Record<string, unknown> = {};
  try {
    meta = selected?.meta ? (JSON.parse(selected.meta) as Record<string, unknown>) : {};
  } catch {
    meta = {};
  }
  const payUrl = typeof meta.payUrl === "string" ? meta.payUrl : "";
  const cryptoUsd = typeof meta.cryptoAmountUsd === "number" ? meta.cryptoAmountUsd : 0;
  const cryptoAsset = typeof meta.cryptoAsset === "string" ? meta.cryptoAsset.toUpperCase() : "";
  const hosted = Boolean(payUrl);
  const manualCrypto = selected && selected.status === "pending" && selected.provider === "crypto" && !hosted ? await cryptoQuote(selected) : null;

  return (
    <div className="app-content app-wide">
      <div className="page-head">
        <span className="eyebrow">access</span>
        <h1>Plan and credits</h1>
        <p>Crypto, card or SBP. No auto-renewal. Access is granted after the payment is confirmed.</p>
        <form action={setCurrency} className="row mt-16">
          <span className="tiny dim">Display currency:</span>
          {(["usd", "eur", "rub"] as const).map((item) => (
            <button key={item} type="submit" name="currency" value={item} className={`btn btn-sm ${currency === item ? "btn-primary" : "btn-ghost"}`}>
              {item.toUpperCase()}
            </button>
          ))}
        </form>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="between">
            <div>
              <div className="stat-label">Current plan</div>
              <h2 className="h3 mt-8">{user.role === "admin" ? "Owner" : plan.name}</h2>
            </div>
            <span className="badge badge-live">{user.role === "admin" ? "∞" : `${tokensShort(quota.remaining)} tokens`}</span>
          </div>
          <p className="small muted mt-16">
            {user.plan === "free"
              ? "Free tier: 30 credits refresh every day, monthly limit 1M tokens."
              : `Active until ${dateEn(user.plan_until)} · ${daysLeft(user.plan_until)} days left.`}
          </p>
          <hr />
          <div className="tiny dim">
            {quota.unlimited
              ? `Tokens: unlimited · ${credits(user.credits_milli)} credits`
              : `Tokens this month: ${tokensShort(quota.used)} of ${tokensShort(quota.limit)} · ${tokensShort(quota.remaining)} left`}
          </div>
          <div className="progress mt-8">
            <i style={{ width: `${tokensPct}%` }} />
          </div>
          <p className="tiny dim mt-8">The limit resets on the 1st. Credits are an internal meter; top them up separately.</p>
        </div>
        <div className="card">
          <div className="stat-label">Promo code</div>
          <h2 className="h3 mt-8" style={{ fontSize: 21 }}>
            Got a code?
          </h2>
          <p className="small muted mt-8 mb-16">Launch codes and partner bonuses. One code per account.</p>
          <RedeemForm />
        </div>
      </div>

      {selected && <InvoicePoller active={["pending", "underpaid"].includes(selected.status)} />}
      {selected && (
        <div className="invoice-box mt-24" id="pay">
          <div className="between">
            <div>
              <span className="badge badge-warn">invoice {selected.id}</span>
              <h2 className="h3 mt-8">{selectedOffer?.name || selected.plan}</h2>
              <p className="small muted">
                {money(selected.amount_minor || selected.amount_kop, selected.currency)} · {selected.credits} credits · until {dateEn(new Date(new Date(selected.created_at).getTime() + selected.days * 86400000).toISOString())}
              </p>
            </div>
            <div className="row">
              {selected.status === "paid" && <Link href={`/app/billing/receipt/${selected.id}`} className="tiny lime">Receipt</Link>}
              <span className={`badge ${selected.status === "paid" ? "badge-ok" : selected.status === "underpaid" ? "badge-warn" : ""}`}>{selected.status}</span>
            </div>
          </div>
          {instructions ? (
            <>
              {hosted && (
                <div className="card-soft mt-16">
                  <div className="between">
                    <div>
                      <span className="eyebrow">{selected.provider === "stripe" ? "card checkout" : "crypto gateway"}</span>
                      <p className="small mt-8">
                        {selected.provider === "stripe"
                          ? `Card payment for ${money(selected.amount_minor || selected.amount_kop, selected.currency)}. You will be redirected to the secure processor.`
                          : `Pay ${cryptoAsset && cryptoAsset !== "ANY" ? cryptoAsset : "crypto"}${cryptoUsd ? ` — $${cryptoUsd}` : ""}. Choose coin and network in the provider window.`}
                      </p>
                    </div>
                    <a className="btn btn-primary" href={payUrl} target="_blank" rel="noreferrer">
                      Open checkout
                    </a>
                  </div>
                  <p className="tiny dim mt-8">Come back here after paying — the status updates automatically.</p>
                </div>
              )}
              <p className="small muted mt-16 mb-8">
                {hosted ? "Or pay manually. " : ""}Open your wallet or bank app, send the amount and put the invoice ID in the memo.
                Then hit “I paid” in support chat.
              </p>
              {manualCrypto?.address && (
                <div className="crypto-box">
                  <div className="crypto-head">
                    <span className="crypto-badge">crypto · {manualCrypto.coin} {manualCrypto.label}</span>
                    <span className="crypto-amount">{manualCrypto.amount.toFixed(manualCrypto.decimals)} {manualCrypto.coin}</span>
                    <span className="tiny dim">≈ ${manualCrypto.usd.toFixed(2)}</span>
                  </div>
                  <div className="crypto-grid">
                    <img className="crypto-qr" src={`/api/billing/invoice/${selected.id}/qr.svg`} alt="QR" />
                    <div className="stack" style={{ gap: 8 }}>
                      <div className="crypto-addr">{manualCrypto.address}</div>
                      <div className="row">
                        <CopyButton text={manualCrypto.address} label="Address" />
                        <CopyButton text={manualCrypto.amount.toFixed(manualCrypto.decimals)} label="Amount" />
                        <CopyButton text={selected.id} label="Memo" />
                      </div>
                      <p className="crypto-note">Send the exact amount on {manualCrypto.label}. Memo: <span className="mono">{selected.id}</span>. Confirmation 5–30 min.</p>
                    </div>
                  </div>
                </div>
              )}
              {!manualCrypto?.address && <div className="instruction">{instructions}</div>}
              <div className="row mt-16">
                <CopyButton text={selected.id} label="Copy invoice ID" />
                <CopyButton text={manualCrypto ? `${manualCrypto.amount.toFixed(manualCrypto.decimals)} ${manualCrypto.coin} · ${manualCrypto.label} · ${manualCrypto.address} · memo ${selected.id}` : instructions} label="Copy payment details" />
                <a
                  href={`https://t.me/${BRAND.supportTg.replace("@", "")}?text=${encodeURIComponent(`Paid invoice ${selected.id}. Please check.`)}`}
                  className="btn btn-primary btn-sm"
                  target="_blank"
                  rel="noreferrer"
                >
                  I paid
                </a>
              </div>
              <p className="tiny dim mt-8">
                The invoice stays open until confirmed or cancelled. Credits are added immediately on confirmation.
              </p>
            </>
          ) : selected.status === "paid" ? (
            <p className="form-ok mt-16">Paid {dateEn(selected.paid_at)} · access granted.</p>
          ) : (
            <p className="muted small mt-16">Status: {selected.status}. Message support if anything looks wrong.</p>
          )}
        </div>
      )}

      <h2 className="h3 mt-40">Activate a plan</h2>
      <p className="small muted">Paid per period. Renew manually.</p>
      <div className="grid-3 mt-16">
        {offers.map((offer) => (
          <div className={`plan ${params.offer === offer.id ? "plan-popular" : ""}`} key={offer.id}>
            {offer.popular && <span className="plan-tag">pro choice</span>}
            <h3 className="plan-name" style={{ fontSize: 17 }}>
              {offer.name}
            </h3>
            <p className="plan-price" style={{ fontSize: 25 }}>
              {usd(offer.priceCents)}
              <small>{offer.days === 365 ? " / year" : " / month"}</small>
            </p>
            <p className="plan-credits">{tokensShort(offer.tokens)} tokens per month</p>
            <div className="row">
              <BuyButton offerId={offer.id} authed className="btn btn-primary btn-sm" provider="crypto" currency={currency}>
                Crypto
              </BuyButton>
              <BuyButton offerId={offer.id} authed className="btn btn-outline btn-sm" provider="card" currency={currency}>
                Card
              </BuyButton>
              <BuyButton offerId={offer.id} authed className="btn btn-ghost btn-sm" provider="sbp">
                SBP
              </BuyButton>
            </div>
          </div>
        ))}
      </div>

      {topup && (
        <div className="card-soft mt-24 between">
          <div>
            <h2 className="h3" style={{ fontSize: 20 }}>
              Top up credits
            </h2>
            <p className="small muted mt-8">{topup.credits} credits for {usd(topup.priceCents)}. Never expire, work on any plan.</p>
          </div>
          <div className="row">
            <BuyButton offerId={topup.id} authed className="btn btn-outline" provider="crypto">
              Buy pack
            </BuyButton>
            <BuyButton offerId={topup.id} authed className="btn btn-ghost" provider="card" currency={currency}>
              Card
            </BuyButton>
          </div>
        </div>
      )}

      <h2 className="h3 mt-40">Invoice history</h2>
      <div className="table-wrap mt-16">
        <table className="table">
          <thead>
            <tr>
              <th>Invoice</th>
              <th>Plan</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Date</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {invoices.length === 0 && (
              <tr>
                <td colSpan={6} className="empty">No payments yet.</td>
              </tr>
            )}
            {invoices.map((invoice) => (
              <tr key={invoice.id}>
                <td className="mono tiny">{invoice.id}</td>
                <td>{invoice.plan}</td>
                <td>{usd(invoice.amount_kop)}</td>
                <td>
                  <span className={`badge ${invoice.status === "paid" ? "badge-ok" : invoice.status === "pending" ? "badge-warn" : ""}`}>
                    {invoice.status}
                  </span>
                </td>
                <td className="tiny dim">{dateEn(invoice.created_at)}</td>
                <td>
                  {invoice.status === "pending" && (
                    <Link href={`/app/billing?invoice=${invoice.id}#pay`} className="tiny lime">
                      pay
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tiny dim mt-16">
        By paying you accept the <Link href="/legal/terms" className="lime">terms</Link>. Refunds follow the{" "}
        <Link href="/legal/refund" className="lime">refund policy</Link>. Prices in USD; RUB/EUR are converted at checkout.
        The operator uses the simplified tax regime, VAT is not charged. Crypto network fees are paid by the sender.
      </p>
    </div>
  );
}
