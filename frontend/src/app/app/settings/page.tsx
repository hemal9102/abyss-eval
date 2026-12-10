import Link from "next/link";
import { redirect } from "next/navigation";
import { createSession, requireUser } from "@/lib/auth";
import { getDb } from "@shared/db";
import { hashPassword, verifyPassword } from "@shared/crypto";
import { cleanName, passwordError } from "@shared/validate";
import { audit } from "@shared/audit";
import { BRAND } from "@/lib/brand";
import { PLANS } from "@shared/plans";
import { credits, dateEn } from "@shared/money";

export const dynamic = "force-dynamic";

async function updateNameAction(formData: FormData) {
  "use server";
  const user = await requireUser("/app/settings");
  const name = cleanName(formData.get("name"));
  if (!name) redirect("/app/settings?error=name");
  await getDb().prepare("UPDATE users SET name = ? WHERE id = ?").run(name, user.id);
  redirect("/app/settings?ok=name");
}

async function changePasswordAction(formData: FormData) {
  "use server";
  const user = await requireUser("/app/settings");
  const current = String(formData.get("current") || "");
  const next = String(formData.get("next") || "");
  if (!verifyPassword(current, user.password_hash)) redirect("/app/settings?error=current");
  const error = passwordError(next);
  if (error) redirect("/app/settings?error=short");
  await getDb().prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(next), user.id);
  await getDb().prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
  await createSession(user.id);
  await audit("user.password_changed", { userId: user.id });
  redirect("/app/settings?ok=password");
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const user = await requireUser("/app/settings");
  const params = await searchParams;
  const plan = PLANS[user.plan as keyof typeof PLANS] || PLANS.free;

  return (
    <div className="app-content">
      <div className="page-head">
        <span className="eyebrow">account</span>
        <h1>Settings</h1>
        <p>Profile, security and access status.</p>
      </div>

      {params.ok && <div className="form-ok mb-16">Saved.</div>}
      {params.error && (
        <div className="form-error mb-16">
          {params.error === "current" && "Current password is wrong."}
          {params.error === "short" && "New password is too short (minimum 8 characters)."}
          {params.error === "name" && "Name cannot be empty."}
        </div>
      )}

      <div className="grid-2">
        <div className="card">
          <h2 className="h3" style={{ fontSize: 20 }}>
            Profile
          </h2>
          <div className="tiny dim mt-8">Email: {user.email || "Telegram account"}</div>
          <div className="tiny dim mt-8">
            Balance: {credits(user.credits_milli)} credits · plan {plan.name}
            {user.plan_until ? ` until ${dateEn(user.plan_until)}` : ""}
          </div>
          <form action={updateNameAction} className="stack mt-16">
            <label className="field">
              <span>Name</span>
              <input className="input" name="name" defaultValue={user.name} maxLength={60} required />
            </label>
            <button className="btn btn-outline" type="submit">
              Save name
            </button>
          </form>
        </div>

        <div className="card">
          <h2 className="h3" style={{ fontSize: 20 }}>
            Password
          </h2>
          <p className="small muted mt-8">Minimum 8 characters. Changing it signs out all other sessions.</p>
          <form action={changePasswordAction} className="stack mt-16">
            <label className="field">
              <span>Current password</span>
              <input className="input" name="current" type="password" required autoComplete="current-password" />
            </label>
            <label className="field">
              <span>New password</span>
              <input className="input" name="next" type="password" required minLength={8} autoComplete="new-password" />
            </label>
            <button className="btn btn-outline" type="submit">
              Change password
            </button>
          </form>
        </div>
      </div>

      <div className="card mt-24">
        <h2 className="h3" style={{ fontSize: 20 }}>
          Telegram and access
        </h2>
        <p className="small muted mt-8">
          Open ABYSS from the Telegram bot to use the same linked account.{" "}
          {user.telegram_id ? "Account is linked." : "Telegram is not linked — sign in with email."}
        </p>
        <div className="row mt-16">
          <a className="btn btn-outline btn-sm" href={`https://t.me/${BRAND.telegramBot}`} target="_blank" rel="noreferrer">
            Open bot
          </a>
          <Link className="btn btn-ghost btn-sm" href="/app/billing">
            Plan and credits
          </Link>
          <Link className="btn btn-ghost btn-sm" href="/app/referrals">
            Partner program
          </Link>
        </div>
        <hr />
        <p className="tiny dim">
          Ref code: <span className="mono">{user.ref_code}</span> · account created {dateEn(user.created_at)}. Support:{" "}
          <a href={`https://t.me/${BRAND.supportTg.replace("@", "")}`} className="lime">
            {BRAND.supportTg}
          </a>
          .
        </p>
      </div>
    </div>
  );
}
