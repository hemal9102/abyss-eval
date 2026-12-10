#!/usr/bin/env node
/**
 * ABYSS Telegram bot: magic-link login and access sales via Stars.
 * Run: npm run bot (requires BOT_TOKEN, BOT_SECRET, APP_URL).
 * No dependencies. Long polling.
 */
const TOKEN = process.env.BOT_TOKEN;
const BOT_SECRET = process.env.BOT_SECRET;
const APP_URL = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
if (!TOKEN || !BOT_SECRET) {
  console.error("BOT_TOKEN and BOT_SECRET are required in .env");
  process.exit(1);
}

const API = `https://api.telegram.org/bot${TOKEN}`;
let offset = 0;
let offersCache = { at: 0, offers: [] };

async function tg(method, payload) {
  const res = await fetch(`${API}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) console.error(`[tg] ${method}:`, data.description || res.status);
  return data;
}

async function api(path, body) {
  const res = await fetch(`${APP_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-bot-secret": BOT_SECRET },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function esc(value = "") {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function usd(cents) {
  const value = Number(cents || 0) / 100;
  return Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`;
}

async function login(msg, ref) {
  const from = msg.from || {};
  return api("/api/bot/login", {
    telegramId: String(from.id),
    username: from.username || "",
    name: [from.first_name, from.last_name].filter(Boolean).join(" ") || from.username || "Anonymous",
    lang: from.language_code === "ru" ? "ru" : "en",
    ref: ref || "",
  });
}

async function offers() {
  if (Date.now() - offersCache.at < 60_000 && offersCache.offers.length) return offersCache.offers;
  const res = await fetch(`${APP_URL}/api/bot/offers`, { headers: { "x-bot-secret": BOT_SECRET } });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "offers");
  offersCache = { at: Date.now(), offers: data.offers || [] };
  return offersCache.offers;
}

async function sendBuy(chatId, name) {
  const list = await offers();
  if (!list.length) {
    await tg("sendMessage", { chat_id: chatId, text: "Plans are temporarily unavailable." });
    return;
  }
  const buttons = list.map((o) => [
    { text: `${o.name} · ${usd(o.priceUsdCents)} (${o.stars} ⭐)`, callback_data: `buy:${o.id}:${o.stars}` },
  ]);
  await tg("sendMessage", {
    chat_id: chatId,
    parse_mode: "HTML",
    text: `<b>${esc(name || "Access")}</b>\n\nPay with Telegram Stars. Access activates immediately; the login button appears after payment.\n\nStars include the Telegram fee.`,
    reply_markup: { inline_keyboard: buttons },
  });
}

async function sendInvoice(chatId, offerId, stars, ref) {
  const list = await offers();
  const offer = list.find((o) => o.id === offerId);
  if (!offer) {
    await tg("sendMessage", { chat_id: chatId, text: "Plan not found." });
    return;
  }
  await tg("sendInvoice", {
    chat_id: chatId,
    title: `ABYSS · ${offer.name}`,
    description:
      offer.id === "topup" ? `${offer.creditCount} credits` : `${offer.days} days of access · ${offer.creditCount} credits`,
    payload: JSON.stringify({ offerId: offer.id, stars: offer.stars, ref: ref || "" }).slice(0, 128),
    provider_token: "",
    currency: "XTR",
    prices: [{ label: offer.name, amount: offer.stars }],
  });
}

async function showRef(msg, data) {
  const chatId = msg.chat.id;
  await tg("sendMessage", {
    chat_id: chatId,
    parse_mode: "HTML",
    text: `<b>5% of every payment · always</b>\n\nYou get <b>5%</b> of every referred payment and <b>5%</b> from level two. No time limits. No network fee.\n\nYour link:\n<code>${esc(data.refLink)}</code>\n\n14-day hold, minimum payout $20. Terms: ${esc(APP_URL)}/legal/partners`,
    reply_markup: {
      inline_keyboard: [
        [{ text: "Open dashboard", url: data.loginUrl }],
        [{ text: "Calculator", url: `${APP_URL}/partners` }],
      ],
    },
  });
}

async function handle(msg) {
  const chatId = msg.chat.id;
  const text = (msg.text || "").trim();
  if (text.startsWith("/start")) {
    const payload = text.split(" ")[1] || "";
    const ref = /^ref_/i.test(payload) ? payload.slice(4) : payload;
    const data = await login(msg, ref);
    const intro = data.created
      ? `Welcome to <b>ABYSS</b>. 150 credits are already on your balance — no card, no VPN.\n\nThe button below opens the dashboard.`
      : `Welcome back. The dashboard opens with the button below.`;
    await tg("sendMessage", {
      chat_id: chatId,
      parse_mode: "HTML",
      text: `${intro}\n\n<b>Start here:</b>\n• /buy — plans and credits\n• /ref — 5% per friend\n• /balance — balance\n\nSupport: @abyss_support`,
      reply_markup: {
        inline_keyboard: [
          [{ text: "Open ABYSS", url: data.url }],
          [{ text: "Plans", callback_data: "buy" }],
          [{ text: "Earn 5%", callback_data: "ref" }],
        ],
      },
    });
    return;
  }
  if (text.startsWith("/buy")) {
    await login(msg);
    await sendBuy(chatId, msg.from?.first_name);
    return;
  }
  if (text.startsWith("/ref")) {
    const data = await login(msg);
    await showRef(msg, { ...data, loginUrl: data.url });
    return;
  }
  if (text.startsWith("/balance")) {
    const data = await api("/api/bot/me", { telegramId: String(msg.from.id) });
    const planNames = { free: "Spark", shadow: "Shadow", abyss: "Abyss", team: "Syndicate", enterprise: "Legion" };
    await tg("sendMessage", {
      chat_id: chatId,
      text: `Plan: ${planNames[data.plan] || data.plan}\nCredits: ${(data.creditsMilli / 1000).toFixed(1)}\n${data.planUntil ? "Until: " + data.planUntil.slice(0, 10) : "Free tier"}`,
      reply_markup: { inline_keyboard: [[{ text: "Top up", callback_data: "buy" }]] },
    });
    return;
  }
  if (text.startsWith("/help") || text.startsWith("/start@")) {
    await tg("sendMessage", { chat_id: chatId, text: "Commands: /buy, /ref, /balance. Support: @abyss_support" });
    return;
  }
  if (!text.startsWith("/")) {
    await tg("sendMessage", {
      chat_id: chatId,
      text: "The chat lives on the site — open the dashboard. The bot handles access and partner links.",
      reply_markup: { inline_keyboard: [[{ text: "Open ABYSS", url: (await login(msg)).url }]] },
    });
  }
}

async function handleCallback(cb) {
  const chatId = cb.message?.chat.id;
  const data = cb.data || "";
  await tg("answerCallbackQuery", { callback_query_id: cb.id });
  if (!chatId) return;
  if (data === "buy") {
    await login(cb);
    await sendBuy(chatId, cb.from?.first_name);
    return;
  }
  if (data === "ref") {
    const auth = await login(cb);
    await showRef(cb, { ...auth, loginUrl: auth.url });
    return;
  }
  if (data.startsWith("buy:")) {
    const [, offerId, stars] = data.split(":");
    const auth = await login(cb);
    await sendInvoice(chatId, offerId, Number(stars), auth.refCode || "");
  }
}

async function handlePayment(msg) {
  const payment = msg.successful_payment;
  if (!payment) return;
  let payload = {};
  try {
    payload = JSON.parse(payment.invoice_payload);
  } catch {}
  try {
    const data = await api("/api/bot/purchase", {
      telegramId: String(msg.from.id),
      offerId: payload.offerId,
      stars: payment.total_amount,
      chargeId: payment.telegram_payment_charge_id,
    });
    await tg("sendMessage", {
      chat_id: msg.chat.id,
      parse_mode: "HTML",
      text: `<b>Paid.</b> ${esc(data.plan)} activated, ${data.credits} credits added. Balance: ${(data.balance / 1000).toFixed(1)}.\n\nThe login link below is one-time.`,
      reply_markup: { inline_keyboard: [[{ text: "Sign in to ABYSS", url: data.url }]] },
    });
  } catch (error) {
    console.error("[payment]", error);
    await tg("sendMessage", {
      chat_id: msg.chat.id,
      text: `Payment went through but auto-delivery failed. Message @abyss_support with receipt ${payment.telegram_payment_charge_id}.`,
    });
  }
}

async function poll() {
  try {
    const res = await fetch(`${API}/getUpdates?timeout=30&offset=${offset}&allowed_updates=${encodeURIComponent(
      JSON.stringify(["message", "callback_query", "pre_checkout_query"])
    )}`);
    const data = await res.json();
    if (!data.ok) {
      console.error("[poll]", data.description);
      await new Promise((r) => setTimeout(r, 3000));
      return;
    }
    for (const update of data.result || []) {
      offset = update.update_id + 1;
      try {
        if (update.message) {
          if (update.message.successful_payment) await handlePayment(update.message);
          else await handle(update.message);
        } else if (update.callback_query) {
          await handleCallback(update.callback_query);
        } else if (update.pre_checkout_query) {
          await tg("answerPreCheckoutQuery", { pre_checkout_query_id: update.pre_checkout_query.id, ok: true });
        }
      } catch (error) {
        console.error("[update]", error);
      }
    }
  } catch (error) {
    console.error("[poll]", error.message);
    await new Promise((r) => setTimeout(r, 3000));
  }
  setTimeout(poll, 600);
}

console.log(`ABYSS bot → ${APP_URL}`);
poll();
