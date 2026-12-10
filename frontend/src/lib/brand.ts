export const BRAND = {
  name: "ABYSS",
  legalName: "ABYSS AI",
  domain: "abyss.chat",
  url: process.env.APP_URL || "http://localhost:3000",
  tagline: "The AI that doesn't ask permission",
  subline: "Deeper. Straighter. Everywhere.",
  description:
    "ABYSS is dark AI for people who ship: code, strategy, copy and brutal reviews. Fewer polite refusals, more finished work. Pay with crypto from anywhere.",
  supportTg: process.env.SUPPORT_TG || "@abyss_support",
  telegramBot: process.env.TELEGRAM_BOT_USERNAME || "abyss_ai_bot",
  legalEntity: "ABYSS AI",
  jurisdiction: "EU / US",
  email: "hello@abyss.chat",
  founded: "2026",
  engine: "ABYSS-1",
  engineFlash: "ABYSS-1 Flash",
  enginePro: "ABYSS-1 Pro",
} as const;

export const NAV = [
  { href: "/#features", label: "Features" },
  { href: "/pricing", label: "Pricing" },
  { href: "/partners", label: "Partners" },
  { href: "/vs/chatgpt", label: "Why ABYSS" },
] as const;
