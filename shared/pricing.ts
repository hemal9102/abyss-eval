export interface PriceSettings {
  markup: number;
  credit_retail_cents: number;
  price_flash_input_usd: number;
  price_flash_output_usd: number;
  price_flash_cached_usd: number;
  price_pro_input_usd: number;
  price_pro_output_usd: number;
  price_pro_cached_usd: number;
}

/**
 * Credit is an internal unit. 1 credit ≈ $0.01 retail (`credit_retail_cents`).
 * COGS is stored in USD micros; provider prices are per 1M tokens.
 * Peak prices are used so margin never falls below the configured markup.
 */
export function calcCostAndCredits(
  settings: PriceSettings,
  model: "flash" | "pro",
  tokens: { input: number; cached: number; output: number }
): { costMicros: number; creditsMilli: number } {
  const inputPrice = model === "pro" ? settings.price_pro_input_usd : settings.price_flash_input_usd;
  const outputPrice = model === "pro" ? settings.price_pro_output_usd : settings.price_flash_output_usd;
  const cachedPrice = model === "pro" ? settings.price_pro_cached_usd : settings.price_flash_cached_usd;
  const uncached = Math.max(0, tokens.input - tokens.cached);
  const usd = (uncached * inputPrice + tokens.cached * cachedPrice + tokens.output * outputPrice) / 1_000_000;
  const costMicros = Math.round(usd * 1_000_000);
  const markup = Math.max(1, settings.markup);
  const retailMicros = Math.max(1, settings.credit_retail_cents) * 10_000; // 1 cent = 10,000 micros
  const creditsMilli = Math.max(1, Math.ceil((costMicros * markup * 1000) / retailMicros));
  return { costMicros, creditsMilli };
}

export function estimatePromptTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 3.1));
}

/** Credits (milli) per token with markup. */
export function tokenRates(settings: PriceSettings, model: "flash" | "pro"): { input: number; output: number } {
  const inputPrice = model === "pro" ? settings.price_pro_input_usd : settings.price_flash_input_usd;
  const outputPrice = model === "pro" ? settings.price_pro_output_usd : settings.price_flash_output_usd;
  const markup = Math.max(1, settings.markup);
  const retailMicros = Math.max(1, settings.credit_retail_cents) * 10_000;
  const rate = (usdPerM: number) => ((usdPerM / 1_000_000) * 1_000_000 * markup * 1000) / retailMicros;
  return { input: rate(inputPrice), output: rate(outputPrice) };
}
