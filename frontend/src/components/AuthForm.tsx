"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Intent = "user" | "partner";
type Lang = "ru" | "en";

const COPY = {
  ru: {
    loginTitle: "С возвращением.",
    loginSub: "Продолжи с того места, где остановился.",
    userTitle: "Создать доступ.",
    userSub: "150 кредитов бесплатно. Без карты и VPN.",
    partnerTitle: "Запустить партнёрку.",
    partnerSub: "5% с каждого платежа. Личная ссылка и кабинет — сразу после регистрации.",
    userTab: "Мне нужен ИИ",
    partnerTab: "Хочу зарабатывать",
    name: "Как тебя звать",
    namePh: "Имя",
    email: "Email",
    password: "Пароль",
    passwordPh: "минимум 8 символов",
    terms: "Принимаю",
    offer: "оферту",
    privacy: "политику данных",
    termsEnd: "и подтверждаю 18+.",
    submit: "Создать аккаунт",
    partnerSubmit: "Создать партнёрский аккаунт",
    loading: "Секунду…",
    login: "Войти",
    have: "Уже есть аккаунт?",
    no: "Нет аккаунта?",
    register: "Зарегистрироваться",
    forgot: "Забыл пароль — напиши в поддержку из Telegram, сбросим вручную.",
  },
  en: {
    loginTitle: "Welcome back.",
    loginSub: "Pick up where you left off.",
    userTitle: "Create access.",
    userSub: "150 free credits. No card, no VPN.",
    partnerTitle: "Start earning.",
    partnerSub: "5% of every payment. Your link and partner dashboard are ready after signup.",
    userTab: "I need AI",
    partnerTab: "I want to earn",
    name: "Your name",
    namePh: "Name",
    email: "Email",
    password: "Password",
    passwordPh: "8+ characters",
    terms: "I accept the",
    offer: "terms",
    privacy: "privacy policy",
    termsEnd: "and confirm 18+.",
    submit: "Create account",
    partnerSubmit: "Create partner account",
    loading: "One moment…",
    login: "Sign in",
    have: "Already have an account?",
    no: "No account yet?",
    register: "Sign up",
    forgot: "Forgot password? Message support on Telegram.",
  },
} as const;

export function AuthForm({
  mode,
  next,
  refCode,
  intent = "user",
  lang = "en",
}: {
  mode: "login" | "register";
  next?: string;
  refCode?: string;
  intent?: Intent;
  lang?: Lang;
}) {
  const t = COPY[lang] || COPY.en;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (mode !== "register") return;
    const plan = sessionStorage.getItem("abyss_plan");
    if (plan && !next) sessionStorage.setItem("abyss_next", `/app/billing?offer=${plan}`);
  }, [mode, next]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const payload: Record<string, unknown> = { email, password };
      if (mode === "register") {
        payload.name = name;
        payload.terms = terms;
        payload.ref = refCode || "";
        payload.intent = intent;
        payload.lang = lang;
        payload.source = `register_${intent}`;
        payload.website = website;
      }
      const res = await fetch(`/api/auth/${mode === "login" ? "login" : "register"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Something went wrong");
      const planNext = sessionStorage.getItem("abyss_next");
      const target = mode === "register" && intent === "partner" ? "/app/referrals?welcome=1" : next || planNext || "/app";
      router.push(lang === "en" ? `${target}${target.includes("?") ? "&" : "?"}lang=en` : target);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setLoading(false);
    }
  }

  const refQuery = refCode ? `&ref=${encodeURIComponent(refCode)}` : "";
  return (
    <form onSubmit={submit} className="stack">
      <div>
        <h1 className="auth-title">
          {mode === "login" ? t.loginTitle : intent === "partner" ? t.partnerTitle : t.userTitle}
        </h1>
        <p className="small muted">{mode === "login" ? t.loginSub : intent === "partner" ? t.partnerSub : t.userSub}</p>
      </div>
      {mode === "register" && (
        <div className="intent-choice" role="tablist" aria-label="Signup intent">
          <Link
            href={`/register?intent=user${refQuery}${lang === "en" ? "&lang=en" : ""}`}
            role="tab"
            aria-selected={intent === "user"}
            className={intent === "user" ? "active" : ""}
          >
            <b>{t.userTab}</b>
            <span>150 / free</span>
          </Link>
          <Link
            href={`/register?intent=partner${refQuery}${lang === "en" ? "&lang=en" : ""}`}
            role="tab"
            aria-selected={intent === "partner"}
            className={intent === "partner" ? "active" : ""}
          >
            <b>{t.partnerTab}</b>
            <span>5%</span>
          </Link>
        </div>
      )}
      {error && <div className="form-error">{error}</div>}
      {mode === "register" && (
        <label className="field">
          <span>{t.name}</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t.namePh} maxLength={60} autoComplete="name" />
        </label>
      )}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        style={{ position: "absolute", left: -9999, height: 0 }}
      />
      <label className="field">
        <span>{t.email}</span>
        <input
          className="input"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@mail.com"
          autoComplete="email"
        />
      </label>
      <label className="field">
        <span>{t.password}</span>
        <input
          className="input"
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={mode === "register" ? t.passwordPh : "••••••••"}
          autoComplete={mode === "register" ? "new-password" : "current-password"}
        />
      </label>
      {mode === "register" && (
        <label className="checkbox">
          <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} required />
          <span>
            {t.terms} <Link href="/legal/terms" target="_blank" className="lime">{t.offer}</Link>,{" "}
            <Link href="/legal/privacy" target="_blank" className="lime">{t.privacy}</Link> {t.termsEnd}
          </span>
        </label>
      )}
      <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading}>
        {loading ? t.loading : mode === "login" ? t.login : intent === "partner" ? t.partnerSubmit : t.submit}
      </button>
      <p className="tiny dim center">
        {mode === "login" ? (
          <>
            {t.no}{" "}
            <Link href={`/register?${refCode ? `ref=${refCode}&` : ""}${lang === "en" ? "lang=en" : "lang=ru"}`} className="lime">
              {t.register}
            </Link>
          </>
        ) : (
          <>
            {t.have} <Link href="/login" className="lime">{t.login}</Link>
          </>
        )}
      </p>
      {mode === "login" && <p className="tiny dim center">{t.forgot}</p>}
    </form>
  );
}
