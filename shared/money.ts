/**
 * Money helpers. All persisted monetary values are USD cents
 * (`amount_kop` keeps its historical column name; one unit = $0.01).
 * Ruble is used only for the optional SBP rail.
 */

export function usd(cents: number, withSymbol = true): string {
  const value = Number(cents || 0) / 100;
  if (!Number.isFinite(value)) return "$0";
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
  return withSymbol ? `$${formatted}` : formatted;
}

export function usdShort(cents: number): string {
  const value = Number(cents || 0) / 100;
  if (!Number.isFinite(value)) return "$0";
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1).replace(".0", "")}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1).replace(".0", "")}k`;
  return usd(cents);
}

export type Currency = "usd" | "eur" | "rub";

/** Convert base USD cents into the target currency's minor unit. */
export function amountFor(currency: Currency, baseCents: number, usdRub: number, eurRub: number): number {
  const value = Math.max(0, Math.round(baseCents || 0));
  if (currency === "rub") return Math.max(1, Math.round(value * Math.max(1, usdRub)));
  if (currency === "eur") return Math.max(1, Math.round((value * Math.max(1, eurRub)) / Math.max(1, usdRub)));
  return Math.max(1, value);
}

export function money(minor: number, currency: Currency): string {
  if (currency === "rub") {
    return `₽${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format((minor || 0) / 100)}`;
  }
  return `${currency === "eur" ? "€" : "$"}${new Intl.NumberFormat("en-US", { minimumFractionDigits: (minor || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 }).format((minor || 0) / 100)}`;
}

export function rubFromUsd(cents: number, fx: number, withSymbol = true): string {
  const value = ((cents || 0) / 100) * Math.max(1, fx);
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
  return withSymbol ? `₽${formatted}` : formatted;
}

/** @deprecated kept for older call sites: argument is USD cents. */
export function rub(cents: number, withSymbol = true): string {
  return usd(cents, withSymbol);
}

export function rubShort(cents: number): string {
  return usdShort(cents);
}

export function coin(value: number, decimals = 2): string {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: false,
  }).format(Math.max(0, value));
}

export function credits(milli: number): string {
  const value = (milli || 0) / 1000;
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
}

export function creditsShort(milli: number): string {
  const value = (milli || 0) / 1000;
  if (value >= 1000) return `${(value / 1000).toFixed(1).replace(".0", "")}k`;
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
}

export function tokensShort(value: number): string {
  const v = Math.max(0, Math.round(value || 0));
  if (v >= 1_000_000) {
    const millions = v / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1).replace(".0", "")}M`;
  }
  if (v >= 1_000) return `${Math.round(v / 1000)}k`;
  return String(v);
}

export function pct(value: number, digits = 1): string {
  return `${value.toFixed(digits)}%`;
}

/** Calendar date in UTC, used for free-tier resets. */
export function utcDate(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** @deprecated alias for older call sites. */
export const mskDate = utcDate;

export function dateEn(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));
}

export function dateTimeEn(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(iso));
}

/** @deprecated aliases for older call sites. */
export const dateRu = dateEn;
export const dateTimeRu = dateTimeEn;

export function daysLeft(iso: string | null): number {
  if (!iso) return 0;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
}

export function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
}
