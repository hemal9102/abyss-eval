import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getDb } from "@shared/db";
import { dateTimeEn, money } from "@shared/money";
import { BRAND } from "@/lib/brand";
import type { Invoice } from "@shared/types";
import { PrintButton } from "@/components/PrintButton";

export const dynamic = "force-dynamic";

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const invoice = (await getDb().prepare("SELECT * FROM invoices WHERE id = ? AND user_id = ?").get(id, user.id)) as Invoice | undefined;
  if (!invoice) notFound();

  return (
    <div className="app-content narrow">
      <div className="between mb-16">
        <Link href={`/app/billing?invoice=${invoice.id}`} className="tiny dim">← Back to the invoice</Link>
        <span className="badge">{invoice.status}</span>
      </div>
      <div className="card">
        <div className="between">
          <div>
            <span className="eyebrow">receipt</span>
            <h1 className="h3 mt-8">ABYSS · {invoice.id}</h1>
          </div>
          <div style={{ textAlign: "right" }}>
            <div className="tiny dim">{dateTimeEn(invoice.paid_at || invoice.created_at)}</div>
            <div className="mono tiny">{user.email}</div>
          </div>
        </div>
        <hr />
        <table className="table">
          <tbody>
            <tr><td>Plan</td><td>{invoice.plan}</td></tr>
            <tr><td>Credits</td><td>{invoice.credits}</td></tr>
            <tr><td>Provider</td><td>{invoice.provider}</td></tr>
            <tr><td>Amount</td><td className="lime">{money(invoice.amount_minor || invoice.amount_kop, invoice.currency)}</td></tr>
          </tbody>
        </table>
        <p className="tiny dim mt-16">
          {BRAND.legalName}. The operator applies the simplified tax regime (NPD); VAT is not charged.
          Tax note: services are digital, supplied from the operator’s country. Keep this receipt for your records.
        </p>
        <PrintButton />
      </div>
    </div>
  );
}
