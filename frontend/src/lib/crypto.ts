import "server-only";
import { getNumber, getSetting } from "@shared/settings";

export const CRYPTO_NETWORKS = {
  usdt_trc20: { coin: "USDT", label: "TRC-20", key: "crypto_usdt_trc20", decimals: 2, usdKey: null },
  btc: { coin: "BTC", label: "Bitcoin", key: "crypto_btc", decimals: 8, usdKey: "crypto_btc_usd" },
  eth: { coin: "ETH", label: "Ethereum", key: "crypto_eth", decimals: 8, usdKey: "crypto_eth_usd" },
  ton: { coin: "TON", label: "Toncoin", key: "crypto_ton", decimals: 4, usdKey: "crypto_ton_usd" },
} as const;

export type CryptoNetwork = keyof typeof CRYPTO_NETWORKS;

export async function cryptoQuote(invoice: { amount_kop: number; meta: string | null }) {
  let meta: { network?: string } = {};
  try {
    meta = JSON.parse(invoice.meta || "{}");
  } catch {}
  const network = (meta.network && meta.network in CRYPTO_NETWORKS ? meta.network : "usdt_trc20") as CryptoNetwork;
  const cfg = CRYPTO_NETWORKS[network];
  const address = await getSetting(cfg.key);
  const usd = invoice.amount_kop / 100;
  const price = cfg.usdKey ? Math.max(0.000001, await getNumber(cfg.usdKey)) : 1;
  return {
    network,
    coin: cfg.coin,
    label: cfg.label,
    address,
    usd,
    amount: usd / price,
    decimals: cfg.decimals,
  };
}
