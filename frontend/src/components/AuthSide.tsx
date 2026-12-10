import Link from "next/link";
import { Logo } from "@/components/Logo";

export function AuthSide({ intent = "user", lang = "en" }: { intent?: "user" | "partner"; lang?: "ru" | "en" }) {
  const en = lang === "en";
  const partner = intent === "partner";
  return (
    <aside className="auth-side">
      <Link href={en ? "/" : "/ru"}>
        <Logo />
      </Link>
      <div>
        <p className="auth-quote">
          {en ? (
            partner ? (
              <>«Traffic is rented. <b>A network is owned.</b>»</>
            ) : (
              <>«Stop asking <b>“explain how”</b>. Start asking <b>“do it”</b>.»</>
            )
          ) : partner ? (
            <>«Трафик арендуют. <b>Сеть — строят.</b>»</>
          ) : (
            <>«Хватит спрашивать <b>«объясни, как»</b>. Спрашивай: <b>«сделай»</b>.»</>
          )}
        </p>
        <div className="auth-list">
          {partner ? (
            en ? (
              <>
                <span>5% of every payment — yours</span>
                <span>No limits, no diminishing rates</span>
                <span>Crypto payouts worldwide, hold 14 days</span>
                <span>Link, creatives and dashboard instantly</span>
              </>
            ) : (
              <>
                <span>5% с каждого платежа — тебе</span>
                <span>Без лимитов и снижения ставки</span>
                <span>Выплаты криптой и СБП, холд 14 дней</span>
                <span>Ссылка, креативы и кабинет — сразу</span>
              </>
            )
          ) : en ? (
            <>
              <span>6 modes: code, strategy, copy, roast</span>
              <span>Pay with crypto, card or SBP</span>
              <span>5% partner payout on every payment</span>
              <span>150 credits free, no card</span>
            </>
          ) : (
            <>
              <span>6 режимов: код, стратегия, тексты, роаст</span>
              <span>Оплата криптой, СБП или картой РФ</span>
              <span>5% с каждого платежа партнёру</span>
              <span>150 кредитов сразу, без карты</span>
            </>
          )}
        </div>
      </div>
      <p className="tiny dim">ABYSS · dark AI · 18+</p>
    </aside>
  );
}
