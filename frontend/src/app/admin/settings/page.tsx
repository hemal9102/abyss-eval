import { requireAdmin } from "@/lib/auth";
import { getSettingsObject } from "@shared/settings";
import { DEFAULT_SETTINGS } from "@shared/defaults";
import { saveSettingsAction } from "../actions";
import { pct } from "@shared/money";

export const dynamic = "force-dynamic";

const LABELS: Record<string, string> = {
  app_url: "URL приложения",
  announcement: "Строка-объявление на главной (пусто = скрыть)",
  support_tg: "Telegram поддержки",
  brand_tagline: "Слоган",
  maintenance_text: "Текст при стоп-кране",
  markup: "Целевая наценка, ×",
  credit_retail_cents: "Розничная цена 1 кредита, центы USD",
  fx_rub: "Курс USD→₽ (только для СБП)",
  model_flash: "Flash-модель",
  model_pro: "Pro-модель",
  provider_base_url: "Base URL провайдера (Chat Completions-совместимый)",
  provider_api_key: "API-ключ провайдера",
  provider_use_proxy: "Использовать прокси",
  proxy_url: "HTTP-прокси для запросов к модели",
  fallback_base_url: "Резервный Base URL",
  fallback_api_key: "Резервный API-ключ",
  fallback_model: "Резервная модель",
  price_flash_input_usd: "Flash: вход $/1M",
  price_flash_output_usd: "Flash: выход $/1M",
  price_flash_cached_usd: "Flash: кэш $/1M",
  price_pro_input_usd: "Pro: вход $/1M",
  price_pro_output_usd: "Pro: выход $/1M",
  price_pro_cached_usd: "Pro: кэш $/1M",
  max_context_chars: "Максимум символов контекста",
  max_context_messages: "Максимум сообщений контекста",
  signup_credits: "Кредитов при регистрации",
  free_daily_credits: "Бесплатных кредитов в день",
  ref_first_payment_rate: "Реф: ставка L1, %",
  ref_l1_rate: "Реф: ставка L1 при продлении, %",
  ref_l1_months: "Реф: лимит L1, месяцев",
  ref_l2_rate: "Реф: ставка L2, %",
  ref_l2_months: "Реф: лимит L2, месяцев",
  ref_hold_days: "Холд выплат, дней",
  ref_min_payout_usd: "Мин. выплата, $",
  ref_bonus_credits: "Бонус рефереру за оплату друга",
  ref_friend_bonus_credits: "Бонус другу при регистрации",
  ref_cookie_days: "Срок реф-cookie, дней",
  share_reward_credits: "Бонус за шаринг ответа",
  share_reward_cap_month: "Лимит бонусов за шаринг, мес.",
  sbp_phone: "Телефон СБП",
  sbp_bank: "Банк СБП",
  usdt_trc20: "USDT TRC-20 адрес (ручной резерв)",
  crypto_gateway: "Крипто-шлюз (manual / nowpayments / cryptomus)",
  crypto_api_key: "Крипто: API-ключ",
  crypto_merchant_id: "Cryptomus: merchant UUID",
  crypto_ipn_secret: "NOWPayments: IPN secret",
  crypto_default_asset: "Крипто: актив по умолчанию (any или usdt)",
  crypto_markup_pct: "Крипто: наценка на курс, %",
  crypto_min_usd: "Крипто: минимальная сумма, $",
  crypto_network_default: "Крипто: сеть по умолчанию",
  crypto_usdt_trc20: "USDT TRC-20 адрес",
  crypto_btc: "BTC адрес",
  crypto_eth: "ETH адрес",
  crypto_ton: "TON адрес",
  crypto_btc_usd: "BTC цена, $",
  crypto_eth_usd: "ETH цена, $",
  crypto_ton_usd: "TON цена, $",
  stripe_secret_key: "Stripe: secret key",
  stripe_webhook_secret: "Stripe: webhook signing secret",
  stripe_currency: "Stripe: валюта (usd/eur)",
  fx_eur_rub: "Курс EUR→₽ для витрины",
  card_gateway: "Карточный шлюз (manual / stripe)",
  card_note: "Инструкция для ручной карты",
  payouts_paused: "Пауза выплат (1 = стоп)",
  partner_auto_approve: "Авто-одобрение партнёров (1 = да)",
  fraud_max_open_invoices: "Лимит открытых счетов",
  fraud_max_daily_invoices: "Лимит счетов в день",
  fraud_max_payouts_day: "Лимит заявок на вывод в день",
  smtp_host: "SMTP host",
  smtp_port: "SMTP port",
  smtp_user: "SMTP user",
  smtp_password: "SMTP password",
  smtp_from: "SMTP from",
  support_email: "Email поддержки",
  notify_admin_tg: "Telegram admin для алертов",
  stars_per_usd: "Telegram Stars за $1",
  payment_note: "Инструкция к оплате",
  metrika_id: "ID Яндекс.Метрики",
  prompt_extra: "Доп. системная инструкция (всем)",
  plan_shadow_price_kop: "Тень: цена, центы USD",
  plan_shadow_credits: "Тень: кредитов",
  plan_shadow_tokens: "Тень: токенов в месяц",
  plan_abyss_price_kop: "Бездна: цена, центы USD",
  plan_abyss_credits: "Бездна: кредитов",
  plan_abyss_tokens: "Бездна: токенов в месяц",
  plan_team_price_kop: "Синдикат: цена, центы USD",
  plan_team_credits: "Синдикат: кредитов",
  plan_team_tokens: "Синдикат: токенов в месяц",
  plan_enterprise_price_kop: "Легион: цена, центы USD",
  plan_enterprise_credits: "Легион: кредитов",
  plan_enterprise_tokens: "Легион: токенов в месяц",
  plan_shadow_year_price_kop: "Тень год: цена, центы USD",
  plan_shadow_year_credits: "Тень год: кредитов",
  plan_shadow_year_tokens: "Тень год: токенов в месяц",
  plan_abyss_year_price_kop: "Бездна год: цена, центы USD",
  plan_abyss_year_credits: "Бездна год: кредитов",
  plan_abyss_year_tokens: "Бездна год: токенов в месяц",
  plan_team_year_price_kop: "Синдикат год: цена, центы USD",
  plan_team_year_credits: "Синдикат год: кредитов",
  plan_team_year_tokens: "Синдикат год: токенов в месяц",
  topup_price_kop: "Пакет: цена, центы USD",
  topup_credits: "Пакет: кредитов",
  free_history_days: "История free, дней",
  terms_version: "Версия оферты",
  ref_terms_version: "Версия партнёрского соглашения",
};

export default async function AdminSettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; warn?: string }> }) {
  await requireAdmin();
  const params = await searchParams;
  const keys = Object.keys(DEFAULT_SETTINGS);
  const settings = await getSettingsObject(keys);

  const numeric = (key: string) => Number(settings[key]) || 0;
  const flashCost1k = numeric("price_flash_output_usd") / 1000;
  const proCost1k = numeric("price_pro_output_usd") / 1000;
  const retail = numeric("credit_retail_cents") || 1;
  const markup = numeric("markup") || 10;
  const flashMargin = 1 - 1 / Math.max(1, markup);
  const flashCredits = (flashCost1k * 100 * markup) / retail;
  const proCredits = (proCost1k * 100 * markup) / retail;

  const secretKeys = new Set(["provider_api_key", "fallback_api_key", "crypto_api_key", "crypto_ipn_secret", "stripe_secret_key", "stripe_webhook_secret"]);
  const input = (key: string, extra: Record<string, unknown> = {}) => (
    <label className="field" key={key}>
      <span>{LABELS[key] || key}</span>
      <input
        className="input"
        name={key}
        defaultValue={secretKeys.has(key) && settings[key] ? `${settings[key].slice(0, 8)}…` : settings[key]}
        {...extra}
      />
    </label>
  );

  return (
    <>
      <div className="admin-head">
        <div><span className="eyebrow">управление</span><h1>Настройки</h1></div>
        <span className={`badge ${markup >= 8 ? "badge-ok" : "badge-warn"}`}>наценка ×{markup} · маржа {pct(flashMargin * 100)}</span>
      </div>
      {params.saved && <div className="form-ok mb-16">Сохранено.</div>}
      {params.warn && <div className="form-error mb-16">Проверь поля: {params.warn}</div>}
      <div className="alert mb-16">
        Секреты (ключ провайдера, BOT_SECRET, PAYMENT_WEBHOOK_SECRET) хранятся в <span className="mono">.env</span> и в этой таблице. Провайдер — Chat Completions-совместимый:{" "}
        <b>{settings.provider_api_key ? "ключ есть" : "ключа нет"}</b>, demo-режим: <b>{process.env.DEMO_MODE === "1" ? "вкл" : "выкл"}</b>.
        После изменения цен пересчитается калькулятор и счета.
      </div>

      <form action={saveSettingsAction}>
        <input type="hidden" name="__booleans" value="1" />
        <div className="settings-grid">
          <section className="settings-section">
            <h2>Общее</h2>
            <div className="stack">
              {input("app_url")}
              {input("support_tg")}
              {input("announcement")}
              {input("maintenance_text")}
              <label className="checkbox"><input type="checkbox" name="registration_open" value="1" defaultChecked={settings.registration_open === "1"} /> Регистрация открыта</label>
              <label className="checkbox"><input type="checkbox" name="kill_switch" value="1" defaultChecked={settings.kill_switch === "1"} /> Стоп-кран чата</label>
            </div>
          </section>
          <section className="settings-section">
            <h2>Провайдер</h2>
            <div className="stack">
              {input("provider_base_url")}
              {input("provider_api_key", { type: "password", autoComplete: "off" })}
              <label className="checkbox"><input type="checkbox" name="provider_use_proxy" value="1" defaultChecked={settings.provider_use_proxy === "1"} /> Использовать прокси</label>
              {input("proxy_url")}
              {input("fallback_base_url")}
              {input("fallback_api_key", { type: "password", autoComplete: "off" })}
              {input("fallback_model")}
            </div>
          </section>
          <section className="settings-section">
            <h2>Экономика</h2>
            <div className="grid-2">
              {input("markup", { type: "number", step: "0.1", min: 3 })}
              {input("credit_retail_cents", { type: "number", step: "0.1", min: 0.1 })}
              {input("fx_rub", { type: "number", step: "0.1", min: 1 })}
              {input("signup_credits", { type: "number", min: 0 })}
              {input("free_daily_credits", { type: "number", min: 0 })}
              {input("free_history_days", { type: "number", min: 0 })}
              {input("max_context_chars", { type: "number", min: 1000 })}
              {input("max_context_messages", { type: "number", min: 1 })}
            </div>
            <table className="table mt-16">
              <thead><tr><th>Модель</th><th>Себест. 1к вых.</th><th>Списываем кредитов</th><th>Маржа</th></tr></thead>
              <tbody>
                <tr><td>Flash</td><td>{flashCost1k.toFixed(3)} ₽</td><td>{flashCredits.toFixed(3)}</td><td>{pct(flashMargin * 100)}</td></tr>
                <tr><td>Pro</td><td>{proCost1k.toFixed(3)} ₽</td><td>{proCredits.toFixed(3)}</td><td>{pct(flashMargin * 100)}</td></tr>
              </tbody>
            </table>
            <p className="tiny dim mt-8">Считаем по пиковому прайсу — маржа внизу при любом часе. 1 кредит ≈ 1 ₽.</p>
          </section>
          <section className="settings-section">
            <h2>Прайс моделей</h2>
            <div className="grid-2">
              {input("model_flash")}
              {input("model_pro")}
              {input("price_flash_input_usd", { type: "number", step: "0.001" })}
              {input("price_flash_output_usd", { type: "number", step: "0.001" })}
              {input("price_flash_cached_usd", { type: "number", step: "0.001" })}
              {input("price_pro_input_usd", { type: "number", step: "0.001" })}
              {input("price_pro_output_usd", { type: "number", step: "0.001" })}
              {input("price_pro_cached_usd", { type: "number", step: "0.001" })}
            </div>
            <p className="tiny dim mt-8">Актуальный прайс провайдера на 09.12.2026: Flash $0.30/$1.20 (вход/выход, пик), Pro $1.32/$3.96. Сверяй перед повышением.</p>
            {input("prompt_extra")}
          </section>
          <section className="settings-section">
            <h2>Тарифы</h2>
            <div className="grid-2">
              {input("plan_shadow_price_kop", { type: "number" })}
              {input("plan_shadow_credits", { type: "number" })}
              {input("plan_shadow_tokens", { type: "number" })}
              {input("plan_abyss_price_kop", { type: "number" })}
              {input("plan_abyss_credits", { type: "number" })}
              {input("plan_abyss_tokens", { type: "number" })}
              {input("plan_team_price_kop", { type: "number" })}
              {input("plan_team_credits", { type: "number" })}
              {input("plan_team_tokens", { type: "number" })}
              {input("plan_enterprise_price_kop", { type: "number" })}
              {input("plan_enterprise_credits", { type: "number" })}
              {input("plan_enterprise_tokens", { type: "number" })}
              {input("plan_shadow_year_price_kop", { type: "number" })}
              {input("plan_shadow_year_credits", { type: "number" })}
              {input("plan_shadow_year_tokens", { type: "number" })}
              {input("plan_abyss_year_price_kop", { type: "number" })}
              {input("plan_abyss_year_credits", { type: "number" })}
              {input("plan_abyss_year_tokens", { type: "number" })}
              {input("plan_team_year_price_kop", { type: "number" })}
              {input("plan_team_year_credits", { type: "number" })}
              {input("plan_team_year_tokens", { type: "number" })}
              {input("topup_price_kop", { type: "number" })}
              {input("topup_credits", { type: "number" })}
            </div>
          </section>
          <section className="settings-section">
            <h2>Реферальная сеть</h2>
            <div className="grid-2">
              {input("ref_first_payment_rate", { type: "number", min: 0, max: 100 })}
              {input("ref_l1_rate", { type: "number", min: 0, max: 100 })}
              {input("ref_l1_months", { type: "number", min: 0 })}
              {input("ref_l2_rate", { type: "number", min: 0, max: 100 })}
              {input("ref_l2_months", { type: "number", min: 0 })}
              {input("ref_hold_days", { type: "number", min: 0 })}
              {input("ref_min_payout_usd", { type: "number", min: 1 })}
              {input("ref_bonus_credits", { type: "number", min: 0 })}
              {input("ref_friend_bonus_credits", { type: "number", min: 0 })}
              {input("ref_cookie_days", { type: "number", min: 1 })}
              {input("share_reward_credits", { type: "number", min: 0 })}
              {input("share_reward_cap_month", { type: "number", min: 0 })}
            </div>
            <p className="tiny dim mt-8">По умолчанию 5% с каждого платежа и 5% со второго уровня, без лимита по времени. Ставки и лимиты можно менять. Холд, минимальная выплата и бонусы — ниже.</p>
          </section>
          <section className="settings-section">
            <h2>Платежи</h2>
            <div className="stack">
              {input("sbp_phone")}
              {input("sbp_bank")}
              {input("usdt_trc20")}
              {input("stars_per_usd", { type: "number", min: 1 })}
              {input("payment_note")}
            </div>
            <p className="tiny dim mt-8">Реквизиты видны только после создания счёта. Для автоматики подключи вебхук `invoice.paid` с HMAC.</p>
          </section>
          <section className="settings-section">
            <h2>Крипто-эквайринг</h2>
            <div className="stack">
              <label className="field">
                <span>{LABELS.crypto_gateway}</span>
                <select className="select" name="crypto_gateway" defaultValue={settings.crypto_gateway}>
                  <option value="manual">manual — реквизиты USDT вручную</option>
                  <option value="nowpayments">NOWPayments — hosted invoice</option>
                  <option value="cryptomus">Cryptomus — hosted invoice</option>
                </select>
              </label>
              {input("crypto_api_key", { type: "password", autoComplete: "off" })}
              {input("crypto_merchant_id")}
              {input("crypto_ipn_secret", { type: "password", autoComplete: "off" })}
              {input("crypto_default_asset")}
              {input("crypto_network_default")}
              <div className="grid-2">
                {input("crypto_markup_pct", { type: "number", step: "0.1", min: 0 })}
                {input("crypto_min_usd", { type: "number", step: "1", min: 1 })}
              </div>
              <div className="grid-2">
                {input("crypto_usdt_trc20")}
                {input("crypto_btc")}
                {input("crypto_eth")}
                {input("crypto_ton")}
                {input("crypto_btc_usd", { type: "number", step: "1", min: 1 })}
                {input("crypto_eth_usd", { type: "number", step: "1", min: 1 })}
                {input("crypto_ton_usd", { type: "number", step: "0.1", min: 0.1 })}
              </div>
            </div>
            <p className="tiny dim mt-8">
              Вебхуки: <span className="mono">{settings.app_url}/api/webhooks/crypto/nowpayments</span> и{" "}
              <span className="mono">/cryptomus</span>. Сумма счёта уже в USD; наценка `crypto_markup_pct` применяется сверху.
              Без ключей работает ручной USDT-резерв.
            </p>
          </section>
          <section className="settings-section">
            <h2>Карты · Stripe</h2>
            <div className="stack">
              {input("stripe_secret_key", { type: "password", autoComplete: "off" })}
              {input("stripe_webhook_secret", { type: "password", autoComplete: "off" })}
              {input("stripe_currency")}
              <label className="field">
                <span>{LABELS.card_gateway}</span>
                <select className="select" name="card_gateway" defaultValue={settings.card_gateway}>
                  <option value="manual">manual — реквизиты вручную</option>
                  <option value="stripe">stripe — hosted checkout</option>
                </select>
              </label>
              {input("card_note")}
              {input("fx_eur_rub", { type: "number", step: "0.1", min: 1 })}
            </div>
            <p className="tiny dim mt-8">
              Вебхук: <span className="mono">{settings.app_url}/api/webhooks/stripe</span>. Включите события{" "}
              <span className="mono">checkout.session.completed</span> и <span className="mono">checkout.session.async_payment_succeeded</span>.
              Без ключей карта работает как ручной счёт.
            </p>
          </section>
          <section className="settings-section">
            <h2>Партнёры, антифрод и выплаты</h2>
            <div className="grid-2">
              {input("payouts_paused", { type: "number", min: 0, max: 1 })}
              {input("partner_auto_approve", { type: "number", min: 0, max: 1 })}
              {input("fraud_max_open_invoices", { type: "number", min: 1 })}
              {input("fraud_max_daily_invoices", { type: "number", min: 1 })}
              {input("fraud_max_payouts_day", { type: "number", min: 1 })}
            </div>
            <p className="tiny dim mt-8">Стоп выплат действует сразу. Новые партнёры по умолчанию ждут ручного одобрения.</p>
          </section>
          <section className="settings-section">
            <h2>Почта и оповещения</h2>
            <div className="stack">
              {input("smtp_host")}
              {input("smtp_port", { type: "number", min: 1 })}
              {input("smtp_user")}
              {input("smtp_password", { type: "password", autoComplete: "off" })}
              {input("smtp_from")}
              {input("support_email")}
              {input("notify_admin_tg")}
            </div>
            <p className="tiny dim mt-8">Письма копятся в уведомлениях. Без SMTP их можно отправить вручную из раздела «Уведомления».</p>
          </section>
          <section className="settings-section">
            <h2>Аналитика и юридическое</h2>
            <div className="stack">
              {input("metrika_id")}
              {input("terms_version")}
              {input("ref_terms_version")}
            </div>
          </section>
        </div>
        <div className="row mt-24">
          <button className="btn btn-primary" type="submit">Сохранить настройки</button>
          <a href="/" target="_blank" className="btn btn-ghost">Посмотреть сайт</a>
        </div>
      </form>
    </>
  );
}
