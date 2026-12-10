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
  alternates: { canonical: "/ru", languages: { en: "/", ru: "/ru" } },
};

export default async function Home() {
  await initDb();
  const user = await getCurrentUser();
  const offers = await getPublicOffers();
  const enterprise = await getOffer("enterprise");
  if (enterprise) offers.push(enterprise);
  const presets = await getDb().prepare("SELECT * FROM presets WHERE active = 1 ORDER BY sort LIMIT 6").all() as {
    id: string;
    emoji: string;
    title: string;
    description: string;
  }[];
  const announcement = await getSetting("announcement");
  const bot = (await getSetting("support_tg")) || BRAND.supportTg;
  return (
    <>
      <Header authed={Boolean(user)} lang="ru" />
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
              <span className="badge badge-live mb-16">ABYSS-1 · VPN не нужен</span>
              <h1 className="h1">
                Нейросеть
                <br />
                без <span className="lime">вежливых</span>
                <br />
                отказов.
              </h1>
              <p className="lead mt-24">
                ABYSS — dark AI для тех, кто делает. Код, стратегии, тексты и жёсткие разборы. Меньше «Отличный вопрос!» —
                больше готовых решений. Оплата криптой из любой страны. Карта и СБП — где доступны.
              </p>
              <div className="hero-cta">
                <Link href={user ? "/app" : "/register?lang=ru"} className="btn btn-primary btn-lg">
                  {user ? "Продолжить в ABYSS" : "Попробовать бесплатно"}
                </Link>
                <Link href="/partners" className="btn btn-outline btn-lg">
                  5% с каждого платежа
                </Link>
              </div>
              <p className="hero-note">150 кредитов · оплата криптой · без VPN · 18+</p>
              <div className="hero-stats">
                <div className="hero-stat">
                  <b>1M</b>
                  <span>окно модели</span>
                </div>
                <div className="hero-stat">
                  <b>5%</b>
                  <span>с каждого платежа</span>
                </div>
                <div className="hero-stat">
                  <b>24/7</b>
                  <span>без выходных</span>
                </div>
              </div>
            </div>
            <HeroDemo />
          </div>
        </section>

        <div className="hero-ticker">
          <span>● <b>CLAUDE? ЗНАЕМ</b></span>
          <span>GPT? ЗНАЕМ</span>
          <span>● <b>ABYSS-1 БЕЗ VPN</b></span>
          <span>ОПЛАТА КРИПТОЙ ИЗ ЛЮБОЙ СТРАНЫ</span>
          <span>● <b>БЕЗ «КАК ЯЗЫКОВАЯ МОДЕЛЬ»</b></span>
          <span>КОД · СТРАТЕГИЯ · ТЕКСТЫ · РОАСТ</span>
        </div>

        <section className="section" id="features">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">не для всех</span>
              <h2 className="h2">Сделано для тех, кому нужен результат, а не процесс.</h2>
              <p className="lead mt-16">
                Шесть режимов с характером. Выбираешь тон — модель не пытается быть милой. Только по делу.
              </p>
            </div>
            <div className="feature-grid">
              {[
                ["◈", "Прямой режим", "Сначала вердикт. Потом аргументы. Без вступления на три абзаца и пересказа вопроса."],
                ["⌘", "Код, который запускается", "TypeScript, Python, Go. Обработка ошибок, крайние случаи, тесты. Не псевдокод из туториала."],
                ["↗", "Стратегия без мотивации", "P&L, воронка, юнит-экономика, риски. Что делать в первые 7 и 30 дней — и что может убить."],
                ["☠", "Жёсткий роаст", "Разбирает идею, оффер и лендинг по слабым местам. Потом показывает, как починить."],
                ["✎", "Тексты, которые продают", "Три варианта жёсткости, выгоды, возражения. Без «инновационных решений» и канцелярита."],
                ["◎", "Разбор по шагам", "Декомпозиция, сценарии, критерии. Отделяет факты от допущений и не выдумывает ссылки."],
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
              <span className="eyebrow">честно</span>
              <h2 className="h2">Почему не просто «ещё один чат».</h2>
            </div>
            <div className="scroll-x">
              <table className="compare">
                <thead>
                  <tr>
                    <th style={{ width: "34%" }}>Критерий</th>
                    <th>ChatGPT</th>
                    <th>Зарубежные AI напрямую</th>
                    <th className="us">ABYSS</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Оплата из любой страны</td>
                    <td className="cross">региональная карта</td>
                    <td className="cross">карта / настройка</td>
                    <td className="us check">крипта, карта, СБП</td>
                  </tr>
                  <tr>
                    <td>Работа без VPN</td>
                    <td className="cross">нет</td>
                    <td className="cross">нет</td>
                    <td className="us check">да</td>
                  </tr>
                  <tr>
                    <td>Прямой тон и режим «без воды»</td>
                    <td>частично</td>
                    <td>настраивается</td>
                    <td className="us check">6 готовых режимов</td>
                  </tr>
                  <tr>
                    <td>Русский интерфейс и поддержка</td>
                    <td>частично</td>
                    <td className="cross">нет</td>
                    <td className="us check">да</td>
                  </tr>
                  <tr>
                    <td>Платим за приведённых</td>
                    <td className="cross">нет</td>
                    <td className="cross">нет</td>
                    <td className="us check">5% с каждого платежа</td>
                  </tr>
                  <tr>
                    <td>Подписка от</td>
                    <td>~$20 / мес</td>
                    <td>по токенам</td>
                    <td className="us">$9 / мес</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="tiny dim mt-16">
              *, «Без отказов» — маркетинговое, не абсолют: политические темы и редкие запросы модель всё равно может
              ограничить. ABYSS — независимый сервис. Сравнение актуально на 12.2026.
            </p>
          </div>
        </section>

        <section className="section">
          <div className="container">
            <div className="between">
              <div className="section-head" style={{ marginBottom: 24 }}>
                <span className="eyebrow">режимы</span>
                <h2 className="h2">Один интеллект. Шесть характеров.</h2>
              </div>
              <Link href={user ? "/app" : "/register?lang=ru"} className="btn btn-primary">
                Открыть режимы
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
                  <span className="eyebrow">партнёрская сеть</span>
                  <p className="mega-percent">5%</p>
                  <h2 className="h2 mt-8">Приведи друга. Получай с каждого платежа.</h2>
                  <p className="lead mt-16">
                    5% с каждого платежа, всегда. Выплаты криптой,
                    картой или СБП — без комиссии сети.
                  </p>
                </div>
                <div className="stack" style={{ minWidth: 260 }}>
                  <div className="card-soft">
                    <div className="tiny dim">10 друзей × тариф Shadow</div>
                    <div className="h3 mt-8">$4.50/мес</div>
                    <div className="tiny dim mt-8">5% с каждого платежа</div>
                  </div>
                  <Link href="/register?intent=partner&lang=ru" className="btn btn-primary">
                    Забрать 5% с друга
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="pricing">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">тарифы</span>
              <h2 className="h2">Честная цена. Без сюрпризов в конце.</h2>
              <p className="lead mt-16">В каждом тарифе — месячный лимит токенов и кредиты на мелкие списания. «Бездна» — 5 млн токенов за $19. Старт бесплатный.</p>
            </div>
            <PricingExplorer offers={offers} authed={Boolean(user)} lang="ru" fx={await getNumber("fx_rub")} />
          </div>
        </section>

        <section className="section" id="faq">
          <div className="container narrow">
            <span className="eyebrow">вопросы</span>
            <h2 className="h2 mb-16">Коротко о главном.</h2>
            <div className="faq">
              {[
                ["Это правда без цензуры?", "Больше, чем у ChatGPT: модель реже уходит в «как языковая модель…», не боится мата и спорных тем. Но полной свободы не бывает: законы, лицензии и политика провайдера остаются. В спорном случае ABYSS даёт рабочую версию и отмечает границу."],
                ["На чём работает ABYSS?", "На модели ABYSS-1 в двух версиях — Flash и Pro, через серверный API. Ты не видишь ключей и не платишь в долларах. Сверху — наши пресеты, интерфейс, история, кредиты и поддержка."],
                ["Нужен VPN?", "Нет. Сервер ABYSS сам ходит к модели, а ты открываешь обычный сайт или Telegram-бота из России."],
                ["Кредиты сгорают?", "Нет, пока подписка активна. На бесплатном тарифе — 30 кредитов в день, остаток не копится. Купленные пакеты не сгорают."],
                ["Можно вернуть деньги?", "Да, по оферте: если сервис не работал и поддержка не починила — вернём неиспользованную часть. Подробности в разделе «Возврат»."],
                ["Как выводить партнёрские?", "От $20, после 14-дневного холда. USDT, BTC, СБП или карта. Комиссия сети — 0. 5% с каждого платежа друга."],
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
              хватит читать
            </span>
            <h2 className="h2">Проверь на своей задаче.</h2>
            <p className="lead mt-16" style={{ margin: "16px auto 0" }}>
              150 кредитов при регистрации. Без карты и VPN. Оплата криптой — из любой страны.
            </p>
            <div className="row mt-24" style={{ justifyContent: "center" }}>
              <Link href={user ? "/app" : "/register?lang=ru"} className="btn btn-primary btn-lg">
                {user ? "Открыть ABYSS" : "Создать аккаунт"}
              </Link>
              <a href={`https://t.me/${BRAND.telegramBot}`} className="btn btn-outline btn-lg" target="_blank" rel="noreferrer">
                Открыть в Telegram
              </a>
            </div>
            <p className="tiny dim mt-16">Поддержка: {bot}</p>
          </div>
        </section>
      </main>
      <Footer lang="ru" />
    </>
  );
}
